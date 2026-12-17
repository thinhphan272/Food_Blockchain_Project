package com.smartchain.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.smartchain.dto.SensorTelemetryDto;
import com.smartchain.entity.StorageProfile;
import com.smartchain.entity.User;
import com.smartchain.model.FoodBatchDocument;
import com.smartchain.repository.mysql.StorageProfileRepository;
import com.smartchain.repository.mysql.UserRepository;
import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;
import org.eclipse.paho.client.mqttv3.*;
import org.eclipse.paho.client.mqttv3.persist.MemoryPersistence;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

@Service
public class MqttIngestionService implements MqttCallbackExtended {

    private static final Logger log = LoggerFactory.getLogger(MqttIngestionService.class);

    public static class ActiveTripContext {
        public String batchCode;
        public String categoryCode;
        public String vehicleId;
        public String deviceId;
        public String productName;
        public double weightKg = 0.0;
        public long departedAtMs = System.currentTimeMillis();
        public double[] originCoords = new double[] { 11.96437, 108.45276 };
        public double[] destCoords = new double[] { 10.71223, 106.73630 };
        public double distanceKm = 0.0;
        public long estimatedDurationMs = 240000L;
        public double progress = 0.0;
        public String demoScenario = "NORMAL";
        public boolean loadingConfirmed = false;
        public boolean isInTransit = false;
        public boolean doorOpen = false;
        public boolean paused = false;
        public long accumulatedTravelMs = 0L;
        public long resumedAtMs = 0L;
        public double chamberTempDrift = 0.0;
        public String currentPhase = "IN_TRANSIT";
        public boolean manualRelayOverride = false;
        public boolean autoCoolingActive = false;
        public long lastRealTelemetryReceived = 0L;
        public long lastOtaSyncSentTime = 0L;
        public long lastFallbackTelemetrySent = 0L;
        public volatile boolean lastObservedDoorOpen = false;
        public volatile long lastDoorViolationLoggedAtMs = 0L;
    }

    @Value("${mqtt.broker:tcp://localhost:1883}")
    private String brokerUrl;

    @Value("${mqtt.clientId:smartchain-backend-service}")
    private String clientId;

    @Value("${mqtt.username:}")
    private String mqttUsername;

    @Value("${mqtt.password:}")
    private String mqttPassword;

    @Value("${mqtt.defaultTopic:smartchain/telemetry/#}")
    private String defaultTopic;

    @Value("${mqtt.simulator-enabled:false}")
    private boolean simulatorEnabled;

    private final ObjectMapper objectMapper;
    private final SimpMessagingTemplate messagingTemplate;
    private final StorageProfileRepository profileRepository;
    private final CassandraTelemetryService cassandraTelemetryService;
    private final RedisPolyglotService redisPolyglotService;
    private final BlockchainLedgerService blockchainLedgerService;

    @Autowired(required = false)
    private UserRepository userRepository;

    private MqttClient mqttClient;
    private String resolvedClientId;
    private final Object mqttLifecycleLock = new Object();
    private final Map<String, ActiveTripContext> activeTrips = new ConcurrentHashMap<>();
    private volatile String latestOtaBatchCode = null;
    private final Map<String, Boolean> manualRelayOverrideByDevice = new ConcurrentHashMap<>();
    private final Map<String, Boolean> autoCoolingByDevice = new ConcurrentHashMap<>();

    public MqttIngestionService(ObjectMapper objectMapper,
            SimpMessagingTemplate messagingTemplate,
            StorageProfileRepository profileRepository,
            CassandraTelemetryService cassandraTelemetryService,
            RedisPolyglotService redisPolyglotService,
            BlockchainLedgerService blockchainLedgerService) {
        this.objectMapper = objectMapper;
        this.messagingTemplate = messagingTemplate;
        this.profileRepository = profileRepository;
        this.cassandraTelemetryService = cassandraTelemetryService;
        this.redisPolyglotService = redisPolyglotService;
        this.blockchainLedgerService = blockchainLedgerService;
    }

    private String toAsciiSafe(String input) {
        if (input == null || input.isBlank())
            return "Nong san Chuoi lanh";
        String normalized = java.text.Normalizer.normalize(input, java.text.Normalizer.Form.NFD)
                .replaceAll("\\p{InCombiningDiacriticalMarks}+", "")
                .replace('đ', 'd')
                .replace('Đ', 'D');
        return normalized.replaceAll("[^\\x20-\\x7E]", "").trim();
    }

    public static String deriveDeviceId(String requestedDeviceId, String vehiclePlate, String batchCode) {
        if (requestedDeviceId != null && !requestedDeviceId.isBlank()
                && !"AUTO".equalsIgnoreCase(requestedDeviceId.trim())) {
            return requestedDeviceId.trim();
        }
        if (vehiclePlate != null && !vehiclePlate.isBlank()) {
            String cleanPlate = vehiclePlate.trim().toUpperCase().replaceAll("[^A-Z0-9]", "");
            if (!cleanPlate.isEmpty()) {
                return "ESP32-" + cleanPlate;
            }
        }
        if (batchCode != null && !batchCode.isBlank()) {
            return "ESP32-" + batchCode.trim().toUpperCase().replaceAll("[^A-Z0-9]", "");
        }
        return "";
    }

    private double haversineKm(double[] from, double[] to) {
        if (from == null || to == null || from.length < 2 || to.length < 2)
            return 30.0;
        double r = 6371.0;
        double dLat = Math.toRadians(to[0] - from[0]);
        double dLon = Math.toRadians(to[1] - from[1]);
        double a = Math.sin(dLat / 2) * Math.sin(dLat / 2)
                + Math.cos(Math.toRadians(from[0])) * Math.cos(Math.toRadians(to[0]))
                        * Math.sin(dLon / 2) * Math.sin(dLon / 2);
        double dist = 2 * r * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
        return Math.max(5.0, Math.round(dist * 10.0) / 10.0);
    }

    private long resolveTripDurationMs(double distanceKm) {
        double km = distanceKm > 0 ? distanceKm : 30.0;

        return Math.max(30_000L, Math.min(90_000L, Math.round(km * 250.0)));
    }

    private double[] resolveFarmCoordinates(String farmName, String batchCode) {
        if (farmName == null)
            return new double[] { 11.96437, 108.45276 };
        String fn = farmName.toLowerCase();
        if (fn.contains("cầu đất") || fn.contains("tuyền lâm") || fn.contains("bio-fresh"))
            return new double[] { 11.88225, 108.55748 };
        if (fn.contains("dalatmilk") || fn.contains("tu tra") || (fn.contains("bò sữa") && fn.contains("đơn dương")))
            return new double[] { 11.74509, 108.42655 };
        if (fn.contains("organica") || fn.contains("đơn dương") || fn.contains("don duong") || fn.contains("organik"))
            return new double[] { 11.76009, 108.49022 };
        if (fn.contains("bảo lộc") || fn.contains("bao loc"))
            return new double[] { 11.54608, 107.80950 };
        if (fn.contains("dalat hasfarm") || fn.contains("nguyên tử lực") || fn.contains("đà lạt") || fn.contains("langbiang") || fn.contains("lâm đồng"))
            return new double[] { 11.96437, 108.45276 };
        if (fn.contains("nha trang") || fn.contains("vân phong") || fn.contains("vạn giã") || fn.contains("khánh hòa"))
            return new double[] { 12.69280, 109.22360 };
        if (fn.contains("thành đạt") || fn.contains("đắk lắk") || fn.contains("cư m'gar"))
            return new double[] { 12.89592, 108.06965 };
        if (fn.contains("ba mọi") || fn.contains("ninh thuận") || fn.contains("ninh phước"))
            return new double[] { 11.56446, 108.98135 };
        if (fn.contains("bình phước") || fn.contains("cpv") || fn.contains("chơn thành") || fn.contains("becamex"))
            return new double[] { 11.44957, 106.64807 };
        if (fn.contains("tây ninh") || fn.contains("baf") || fn.contains("tân châu"))
            return new double[] { 11.55173, 106.17392 };
        if (fn.contains("long an") || fn.contains("đức hòa") || fn.contains("tân đức") || fn.contains("bến lức") || fn.contains("meatdeli"))
            return new double[] { 10.88407, 106.39812 };
        if (fn.contains("lái thiêu") || fn.contains("bình dương") || fn.contains("thuận an") || fn.contains("central kitchen"))
            return new double[] { 10.88043, 106.69864 };
        if (fn.contains("lothamilk") || fn.contains("tam phước") || fn.contains("đồng nai") || fn.contains("long thành"))
            return new double[] { 10.86070, 106.92749 };
        if (fn.contains("tân phú") || fn.contains("cầu tre") || fn.contains("lương thế vinh"))
            return new double[] { 10.76226, 106.62889 };
        if (fn.contains("scsc") || fn.contains("tân sơn nhất") || fn.contains("tân bình"))
            return new double[] { 10.81581, 106.66780 };
        if (fn.contains("cái bè") || fn.contains("hòa lộc") || fn.contains("tiền giang") || fn.contains("mekong") || fn.contains("cần thơ"))
            return new double[] { 10.33916, 106.03906 };
        if (fn.contains("hiệp phước") || fn.contains("nhà bè"))
            return new double[] { 10.64817, 106.74044 };
        if (fn.contains("cát lái") || fn.contains("tân cảng") || fn.contains("biển đông"))
            return new double[] { 10.77431, 106.77094 };
        return new double[] { 11.96437, 108.45276 };
    }

    private double[] resolveStoreCoordinates(String storeName) {
        if (storeName == null)
            return new double[] { 10.71223, 106.73630 };
        String s = storeName.toLowerCase();
        if (s.contains("huỳnh tấn phát"))
            return new double[] { 10.71223, 106.73630 };
        if (s.contains("tân phong") || s.contains("vivocity") || s.contains("phú mỹ hưng") || s.contains("nguyễn văn linh"))
            return new double[] { 10.72994, 106.70339 };
        if (s.contains("quang trung") || s.contains("gò vấp"))
            return new double[] { 10.83482, 106.66401 };
        if (s.contains("thắng lợi") || s.contains("trường chinh") || s.contains("tân phú") || s.contains("tân bình"))
            return new double[] { 10.81805, 106.63075 };
        if (s.contains("xa lộ hà nội") || s.contains("thủ đức") || s.contains("hiệp phú"))
            return new double[] { 10.84823, 106.77457 };
        if (s.contains("cống quỳnh") || s.contains("quận 1"))
            return new double[] { 10.76745, 106.68637 };
        if (s.contains("nguyễn đình chiểu") || s.contains("quận 3"))
            return new double[] { 10.78124, 106.69311 };
        return new double[] { 10.71223, 106.73630 };
    }

    private double[] calculateRoutePosition(ActiveTripContext ctx) {
        if (ctx.paused || ctx.doorOpen || !ctx.isInTransit) {
            double lat = ctx.originCoords[0] + ctx.progress * (ctx.destCoords[0] - ctx.originCoords[0]);
            double lng = ctx.originCoords[1] + ctx.progress * (ctx.destCoords[1] - ctx.originCoords[1]);
            return new double[] { Math.round(lat * 10000.0) / 10000.0, Math.round(lng * 10000.0) / 10000.0 };
        }
        long dur = ctx.estimatedDurationMs > 0 ? ctx.estimatedDurationMs : resolveTripDurationMs(ctx.distanceKm);
        long segmentAnchor = ctx.resumedAtMs > 0 ? ctx.resumedAtMs : ctx.departedAtMs;
        if (segmentAnchor > 0) {
            long segElapsed = Math.max(0L, System.currentTimeMillis() - segmentAnchor);
            long totalActive = ctx.accumulatedTravelMs + segElapsed;
            ctx.progress = Math.min(1.0, (double) totalActive / (double) dur);
        } else {
            ctx.progress = Math.min(1.0, ctx.progress + 0.01);
        }

        double lat = ctx.originCoords[0] + ctx.progress * (ctx.destCoords[0] - ctx.originCoords[0]);
        double lng = ctx.originCoords[1] + ctx.progress * (ctx.destCoords[1] - ctx.originCoords[1]);
        return new double[] { Math.round(lat * 10000.0) / 10000.0, Math.round(lng * 10000.0) / 10000.0 };
    }

    public void updateTripPauseState(String batchCode, boolean paused, boolean doorOpen, double pausedProgress,
            long accumulatedTravelMs, long resumedAtMs) {
        if (batchCode == null || batchCode.isBlank()) {
            return;
        }
        ActiveTripContext ctx = resolveOrCreateTripContext(batchCode);
        ctx.paused = paused;
        ctx.doorOpen = doorOpen;
        if (pausedProgress >= 0.0) {
            ctx.progress = Math.min(1.0, Math.max(0.0, pausedProgress));
        }
        if (accumulatedTravelMs >= 0L) {
            ctx.accumulatedTravelMs = accumulatedTravelMs;
        }
        if (resumedAtMs > 0L) {
            ctx.resumedAtMs = resumedAtMs;
        }
    }

    public void clearActiveTripContext(String batchCode) {
        if (batchCode != null && !batchCode.isBlank()) {
            activeTrips.remove(batchCode);
        }
    }

    private ActiveTripContext resolveOrCreateTripContext(String batchCode) {
        return activeTrips.computeIfAbsent(batchCode, code -> {
            ActiveTripContext ctx = new ActiveTripContext();
            ctx.batchCode = code;
            blockchainLedgerService.findBatchByCode(code).ifPresent(b -> {
                ctx.categoryCode = b.getCategory();
                ctx.productName = toAsciiSafe(b.getProductName());
                ctx.weightKg = b.getTotalWeightKg() != null && b.getTotalWeightKg() > 0 ? b.getTotalWeightKg() : 0.0;
                ctx.vehicleId = String.valueOf(b.getTransportJourney().getOrDefault("vehicle_plate", ""));
                Object devObj = b.getTransportJourney().get("iot_device_id");
                ctx.deviceId = deriveDeviceId(devObj != null ? String.valueOf(devObj) : null, ctx.vehicleId, code);
                String destStore = String.valueOf(b.getTransportJourney().getOrDefault("destination_store", ""));
                ctx.originCoords = extractCoords(b.getTransportJourney().get("origin_coords"),
                        () -> resolveFarmCoordinates(b.getFarmName(), code));
                ctx.destCoords = extractCoords(b.getTransportJourney().get("dest_coords"),
                        () -> resolveStoreCoordinates(destStore));
                Object distObj = b.getTransportJourney().get("distance_km");
                double parsedDist = 0.0;
                if (distObj instanceof Number n) {
                    parsedDist = n.doubleValue();
                } else if (distObj != null) {
                    try {
                        parsedDist = Double.parseDouble(String.valueOf(distObj));
                    } catch (Exception ignored) {
                    }
                }
                ctx.distanceKm = parsedDist > 0 ? parsedDist : haversineKm(ctx.originCoords, ctx.destCoords);
                ctx.estimatedDurationMs = resolveTripDurationMs(ctx.distanceKm);
                Object depObj = b.getTransportJourney().get("departed_at");
                if (depObj != null) {
                    try {
                        ctx.departedAtMs = Instant.parse(String.valueOf(depObj)).toEpochMilli();
                    } catch (Exception ignored) {
                    }
                }
                Object resObj = b.getTransportJourney().get("resumed_at");
                if (resObj != null) {
                    try {
                        ctx.resumedAtMs = Instant.parse(String.valueOf(resObj)).toEpochMilli();
                    } catch (Exception ignored) {
                    }
                } else {
                    ctx.resumedAtMs = ctx.departedAtMs;
                }
                Object accObj = b.getTransportJourney().get("accumulated_travel_ms");
                if (accObj instanceof Number nAcc) {
                    ctx.accumulatedTravelMs = Math.max(0L, nAcc.longValue());
                }
                Object progObj = b.getTransportJourney().get("paused_progress");
                if (progObj instanceof Number nProg) {
                    ctx.progress = Math.min(1.0, Math.max(0.0, nProg.doubleValue()));
                }
                ctx.paused = Boolean.TRUE.equals(b.getTransportJourney().get("trip_paused"));
                ctx.doorOpen = Boolean.TRUE.equals(b.getTransportJourney().get("door_open"));
            });
            return ctx;
        });
    }

    private MqttConnectOptions buildConnectOptions() {
        MqttConnectOptions options = new MqttConnectOptions();
        options.setAutomaticReconnect(false);
        options.setCleanSession(true);
        options.setConnectionTimeout(5);
        if (mqttUsername != null && !mqttUsername.isBlank()) {
            options.setUserName(mqttUsername.trim());
            options.setPassword(mqttPassword != null ? mqttPassword.toCharArray() : new char[0]);
        }
        return options;
    }

    @Override
    public void connectComplete(boolean reconnect, String serverURI) {
        try {
            if (mqttClient != null && mqttClient.isConnected()) {
                mqttClient.subscribe(defaultTopic, 1);
                log.info("[MQTT-INGESTION] {} to {} and subscribed to {}",
                        reconnect ? "Reconnected" : "Connected", serverURI, defaultTopic);
            }
        } catch (MqttException e) {
            log.warn("[MQTT-INGESTION] Failed to subscribe on connectComplete: {}", e.getMessage());
        }
    }

    @PostConstruct
    public void initMqtt() {
        synchronized (mqttLifecycleLock) {
            if (mqttClient != null) {
                return;
            }
            try {
                resolvedClientId = clientId + "-" + UUID.randomUUID().toString().substring(0, 6);
                mqttClient = new MqttClient(brokerUrl, resolvedClientId, new MemoryPersistence());
                mqttClient.setCallback(this);
                mqttClient.connect(buildConnectOptions());
                mqttClient.subscribe(defaultTopic, 1);
                log.info("[MQTT-INGESTION] Connected to broker {} (clientId={}) and subscribed to {}",
                        brokerUrl, resolvedClientId, defaultTopic);
            } catch (MqttException e) {
                log.info("[MQTT-INGESTION] Broker {} not reachable yet ({}). Will retry cleanly.", brokerUrl,
                        e.getMessage());
            }
        }
    }

    @Scheduled(fixedRate = 15000, initialDelay = 15000)
    public void ensureMqttConnection() {
        synchronized (mqttLifecycleLock) {
            if (mqttClient == null) {
                initMqtt();
                return;
            }
            if (!mqttClient.isConnected()) {
                try {
                    mqttClient.disconnectForcibly(500, 500, false);
                } catch (Exception ignored) {
                }
                try {
                    mqttClient.close(true);
                } catch (Exception ignored) {
                }
                mqttClient = null;
                initMqtt();
            }
        }
    }

    @PreDestroy
    public void shutdownMqtt() {
        synchronized (mqttLifecycleLock) {
            if (mqttClient != null) {
                try {
                    if (mqttClient.isConnected()) {
                        mqttClient.disconnectForcibly(500, 500);
                    }
                } catch (Exception ignored) {
                }
                try {
                    mqttClient.close(true);
                } catch (Exception ignored) {
                }
                mqttClient = null;
            }
        }
    }

    private final java.util.Random telemetryJitterRng = new java.util.Random();

    @Scheduled(fixedRate = 2500, initialDelay = 2000)
    public void autoStreamLiveTelemetryWhenTripActive() {
        for (FoodBatchDocument b : blockchainLedgerService.findAllBatches()) {
            String st = b.getStatus() != null ? b.getStatus().trim().toUpperCase() : "";
            boolean isTransit = "IN_TRANSIT".equals(st);
            boolean isLoadingOrSealed = ("READY_FOR_PICKUP".equals(st) || "ASSIGNED_PENDING".equals(st))
                    && (Boolean.TRUE.equals(b.getTransportJourney().get("door_open"))
                            || Boolean.TRUE.equals(b.getTransportJourney().get("loading_confirmed")));
            if (isTransit || isLoadingOrSealed) {
                ActiveTripContext ctx = resolveOrCreateTripContext(b.getBatchCode());
                ctx.isInTransit = isTransit;
                ctx.loadingConfirmed = Boolean.TRUE.equals(b.getTransportJourney().get("loading_confirmed"));
                ctx.doorOpen = Boolean.TRUE.equals(b.getTransportJourney().get("door_open"));
                ctx.paused = Boolean.TRUE.equals(b.getTransportJourney().get("trip_paused"));
                ctx.currentPhase = isTransit ? "IN_TRANSIT" : (ctx.doorOpen ? "DOOR_LOADING" : "PRE_COOL");
            } else {
                activeTrips.remove(b.getBatchCode());
            }
        }

        long now = System.currentTimeMillis();

        for (ActiveTripContext ctx : activeTrips.values()) {
            if (ctx.batchCode == null || "STANDBY".equalsIgnoreCase(ctx.batchCode)) {
                continue;
            }
            boolean needsOtaResync = (ctx.lastRealTelemetryReceived == 0L)
                    || (now - ctx.lastRealTelemetryReceived > 25000L);
            if (needsOtaResync && (now - ctx.lastOtaSyncSentTime >= 8000L)) {
                syncDynamicProfileToEsp32(
                        ctx.batchCode,
                        ctx.categoryCode,
                        ctx.vehicleId,
                        ctx.deviceId,
                        ctx.productName,
                        ctx.weightKg > 0 ? ctx.weightKg : null,
                        ctx.departedAtMs,
                        ctx.currentPhase,
                        ctx.doorOpen);
            }
        }

        if (activeTrips.isEmpty()) {
            return;
        }

        for (ActiveTripContext ctx : activeTrips.values()) {
            if (ctx.batchCode == null || "STANDBY".equalsIgnoreCase(ctx.batchCode)) {
                continue;
            }
            if (now - ctx.lastRealTelemetryReceived < 20000L) {
                continue;
            }

            if (!ctx.isInTransit && !ctx.loadingConfirmed && !ctx.doorOpen && !simulatorEnabled) {
                continue;
            }
            if (now - ctx.lastFallbackTelemetrySent < 2800L) {
                continue;
            }
            ctx.lastFallbackTelemetrySent = now;
            String activeScenario = (ctx.demoScenario != null && !ctx.demoScenario.isBlank()) ? ctx.demoScenario
                    : "NORMAL";

            SensorTelemetryDto dto = buildScenarioTelemetry(ctx, activeScenario);
            dto.setTimestamp(Instant.now());
            evaluateAndEnforceThresholds(dto, ctx);

            try {
                if (mqttClient != null && mqttClient.isConnected()) {
                    String topic = "smartchain/telemetry/" + ctx.batchCode;
                    @SuppressWarnings("unchecked")
                    Map<String, Object> payloadMap = objectMapper.convertValue(dto, Map.class);
                    payloadMap.put("source", "SIMULATED_HEARTBEAT");
                    byte[] bytes = objectMapper.writeValueAsBytes(payloadMap);
                    MqttMessage msg = new MqttMessage(bytes);
                    msg.setQos(1);
                    mqttClient.publish(topic, msg);
                }
            } catch (Exception ignored) {
            }
        }
    }

    public SensorTelemetryDto triggerDemoScenarioNow(String scenarioMode) {
        return triggerDemoScenarioNow(scenarioMode, null);
    }

    public SensorTelemetryDto triggerDemoScenarioNow(String scenarioMode, String requestedBatchCode) {
        String mode = scenarioMode != null ? scenarioMode.toUpperCase() : "NORMAL";
        String targetCategory = switch (mode) {
            case "DEMO2_VEG_CHILLING_INJURY" -> "VEG_FRUIT";
            case "DEMO3_SEAFOOD_GAS" -> "FRESH_SEAFOOD";
            case "DEMO4_FROZEN_DEFROST" -> "DEEP_FROZEN";
            default -> null;
        };

        String resolvedBatchCode = requestedBatchCode;
        if (resolvedBatchCode == null || resolvedBatchCode.isBlank()) {
            if (targetCategory != null) {
                resolvedBatchCode = activeTrips.values().stream()
                        .filter(c -> targetCategory.equalsIgnoreCase(c.categoryCode))
                        .map(c -> c.batchCode)
                        .findFirst()
                        .orElseGet(() -> blockchainLedgerService.findAllBatches().stream()
                                .filter(b -> targetCategory.equalsIgnoreCase(b.getCategory()))
                                .filter(b -> "IN_TRANSIT".equalsIgnoreCase(b.getStatus()))
                                .map(FoodBatchDocument::getBatchCode)
                                .findFirst()
                                .orElseGet(() -> blockchainLedgerService.findAllBatches().stream()
                                        .filter(b -> targetCategory.equalsIgnoreCase(b.getCategory()))
                                        .map(FoodBatchDocument::getBatchCode)
                                        .findFirst()
                                        .orElse(latestOtaBatchCode != null ? latestOtaBatchCode : "")));
            } else {
                resolvedBatchCode = latestOtaBatchCode != null ? latestOtaBatchCode
                        : activeTrips.keySet().stream().findFirst().orElse("");
            }
        }

        if (resolvedBatchCode == null || resolvedBatchCode.isBlank()) {
            throw new IllegalArgumentException("Không tìm thấy lô hàng phù hợp để kích hoạt kịch bản " + mode);
        }

        ActiveTripContext ctx = resolveOrCreateTripContext(resolvedBatchCode);
        ctx.demoScenario = mode;
        SensorTelemetryDto dto = buildScenarioTelemetry(ctx, mode);
        evaluateAndEnforceThresholds(dto, ctx);
        return dto;
    }

    public Map<String, Object> syncDynamicProfileToEsp32(String batchCode, String categoryCode, String vehicleId,
            String deviceId) {
        return syncDynamicProfileToEsp32(batchCode, categoryCode, vehicleId, deviceId, null);
    }

    public Map<String, Object> syncDynamicProfileToEsp32(String batchCode, String categoryCode, String vehicleId,
            String deviceId, String productName) {
        return syncDynamicProfileToEsp32(batchCode, categoryCode, vehicleId, deviceId, productName, null, 0L);
    }

    public static String normalizeCategoryAlias(String categoryCode) {
        if (categoryCode == null) {
            return "VEG_FRUIT";
        }
        String norm = categoryCode.trim().toUpperCase();
        if (norm.isEmpty()) {
            return "VEG_FRUIT";
        }
        return switch (norm) {
            case "FROZEN_FOOD" -> "DEEP_FROZEN";
            case "DAIRY_PROD" -> "DAIRY";
            case "DELI_READY" -> "DELI_HOT";
            case "MEAT_POULTRY" -> "CHILLED_MEAT";
            case "SEAFOOD" -> "FRESH_SEAFOOD";
            default -> norm;
        };
    }

    public Map<String, Object> syncDynamicProfileToEsp32(String batchCode, String categoryCode, String vehicleId,
            String deviceId, String productName, Double totalWeightKg, long departedAtMs) {
        return syncDynamicProfileToEsp32(batchCode, categoryCode, vehicleId, deviceId, productName, totalWeightKg,
                departedAtMs, null, null);
    }

    public Map<String, Object> syncDynamicProfileToEsp32(String batchCode, String categoryCode, String vehicleId,
            String deviceId, String productName, Double totalWeightKg, long departedAtMs,
            String explicitPhase, Boolean explicitDoorOpen) {
        Optional<FoodBatchDocument> batchOpt = (batchCode != null && !batchCode.isBlank())
                ? blockchainLedgerService.findBatchByCode(batchCode)
                : Optional.empty();
        boolean isRunning = batchOpt.map(b -> {
            String st = b.getStatus() != null ? b.getStatus().trim().toUpperCase() : "";
            boolean activeChamber = ("READY_FOR_PICKUP".equals(st) || "ASSIGNED_PENDING".equals(st))
                    && (Boolean.TRUE.equals(b.getTransportJourney().get("door_open"))
                            || Boolean.TRUE.equals(b.getTransportJourney().get("loading_confirmed"))
                            || Boolean.TRUE.equals(explicitDoorOpen));
            return "IN_TRANSIT".equals(st) || activeChamber;
        }).orElse(departedAtMs > 0);

        ActiveTripContext ctx = isRunning ? resolveOrCreateTripContext(batchCode) : new ActiveTripContext();
        ctx.batchCode = batchCode;
        batchOpt.ifPresent(b -> {
            String st = b.getStatus() != null ? b.getStatus().trim().toUpperCase() : "";
            ctx.isInTransit = "IN_TRANSIT".equals(st);
            ctx.loadingConfirmed = Boolean.TRUE.equals(b.getTransportJourney().get("loading_confirmed"));
            ctx.doorOpen = explicitDoorOpen != null ? explicitDoorOpen
                    : Boolean.TRUE.equals(b.getTransportJourney().get("door_open"));
            ctx.currentPhase = explicitPhase != null ? explicitPhase
                    : (ctx.isInTransit ? "IN_TRANSIT" : (ctx.doorOpen ? "DOOR_LOADING" : "PRE_COOL"));
        });
        if (explicitPhase != null) {
            ctx.currentPhase = explicitPhase;
        }
        if (explicitDoorOpen != null) {
            ctx.doorOpen = explicitDoorOpen;
        }
        String rawCat = (categoryCode != null && !categoryCode.isBlank()) ? categoryCode
                : batchOpt.map(FoodBatchDocument::getCategory).orElse("VEG_FRUIT");
        ctx.categoryCode = normalizeCategoryAlias(rawCat);
        ctx.vehicleId = (vehicleId != null && !vehicleId.isBlank() && !"null".equalsIgnoreCase(vehicleId.trim()))
                ? vehicleId.trim()
                : ctx.vehicleId;
        String candidateDevId = (deviceId != null && !deviceId.isBlank()
                && !"null".equalsIgnoreCase(deviceId.trim())
                && !"SENSOR-STORAGE-FARM".equalsIgnoreCase(deviceId.trim()))
                        ? deviceId.trim()
                        : null;
        ctx.deviceId = deriveDeviceId(candidateDevId, ctx.vehicleId, batchCode);
        if (totalWeightKg != null && totalWeightKg > 0) {
            ctx.weightKg = totalWeightKg;
        }
        if (departedAtMs > 0) {
            ctx.departedAtMs = departedAtMs;
        }
        if (!isRunning || ctx.progress <= 0.0) {
            ctx.progress = 0.0;
        }
        batchOpt.ifPresent(b -> {
            ctx.originCoords = extractCoords(b.getTransportJourney().get("origin_coords"),
                    () -> resolveFarmCoordinates(b.getFarmName(), batchCode));
            ctx.destCoords = extractCoords(b.getTransportJourney().get("dest_coords"),
                    () -> resolveStoreCoordinates(
                            String.valueOf(b.getTransportJourney().getOrDefault("destination_store", ""))));
            Object distObj = b.getTransportJourney().get("distance_km");
            if (distObj instanceof Number n && n.doubleValue() > 0) {
                ctx.distanceKm = n.doubleValue();
            } else {
                ctx.distanceKm = haversineKm(ctx.originCoords, ctx.destCoords);
            }
            ctx.estimatedDurationMs = resolveTripDurationMs(ctx.distanceKm);
            if (ctx.weightKg <= 0 && b.getTotalWeightKg() != null) {
                ctx.weightKg = b.getTotalWeightKg();
            }
        });
        if (productName != null && !productName.isBlank()) {
            ctx.productName = toAsciiSafe(productName);
        }
        ctx.demoScenario = "NORMAL";

        StorageProfile profile = profileRepository.findById(ctx.categoryCode)
                .orElse(new StorageProfile(ctx.categoryCode, ctx.categoryCode, 0.0, 4.0, 80.0, 90.0, "NONE",
                        0.0, 7));

        redisPolyglotService.cacheStorageProfile(profile);

        String devId = ctx.deviceId != null ? ctx.deviceId.trim() : "";
        boolean validDeviceTarget = !devId.isEmpty()
                && !"NULL".equalsIgnoreCase(devId)
                && !"SENSOR-STORAGE-FARM".equalsIgnoreCase(devId);
        if (batchOpt.isPresent() && isRunning && validDeviceTarget) {
            this.latestOtaBatchCode = batchCode;
        }

        Map<String, Object> otaPayload = new LinkedHashMap<>();
        otaPayload.put("command", "SET_PROFILE");
        otaPayload.put("batch_code", batchCode);
        otaPayload.put("product_name", ctx.productName != null ? ctx.productName : "Thuc pham");
        otaPayload.put("category", ctx.categoryCode);
        otaPayload.put("min_temp", profile.getMinTemp());
        otaPayload.put("max_temp", profile.getMaxTemp());
        otaPayload.put("min_humidity", profile.getMinHumidity());
        otaPayload.put("max_humidity", profile.getMaxHumidity());
        otaPayload.put("gas_type", profile.getGasType());
        otaPayload.put("max_gas", profile.getMaxGas());
        otaPayload.put("weight_kg", ctx.weightKg > 0 ? ctx.weightKg : 0.0);
        otaPayload.put("vehicle_id", ctx.vehicleId != null ? ctx.vehicleId : "");
        otaPayload.put("device_id", validDeviceTarget ? devId : "");
        otaPayload.put("estimated_duration_ms", ctx.estimatedDurationMs);
        otaPayload.put("phase", ctx.currentPhase != null ? ctx.currentPhase : "IN_TRANSIT");
        otaPayload.put("door_open", ctx.doorOpen);
        otaPayload.put("loading_confirmed", ctx.loadingConfirmed);

        if (validDeviceTarget) {
            String cmdTopic = "smartchain/device/" + devId + "/cmd";
            try {
                if (mqttClient != null && mqttClient.isConnected()) {
                    byte[] bytes = objectMapper.writeValueAsBytes(otaPayload);
                    MqttMessage cmdMsg = new MqttMessage(bytes);
                    cmdMsg.setQos(1);
                    mqttClient.publish(cmdTopic, cmdMsg);
                    ctx.lastOtaSyncSentTime = System.currentTimeMillis();
                    log.info("[MQTT] Published OTA profile for batch {} to {}: {}", batchCode, devId,
                            new String(bytes, StandardCharsets.UTF_8));
                }
            } catch (Exception e) {
                log.warn("[MQTT] Failed to publish OTA profile: {}", e.getMessage());
            }
            messagingTemplate.convertAndSend("/topic/ota-sync", otaPayload);
        } else {
            log.debug("[MQTT] Skipped OTA publish for batch {} due to non-vehicle deviceId '{}'", batchCode, devId);
        }

        if ((ctx.isInTransit || ctx.loadingConfirmed || ctx.doorOpen || simulatorEnabled) && isRunning
                && cassandraTelemetryService.getTelemetryByBatch(batchCode).isEmpty()) {
            try {
                ctx.demoScenario = "NORMAL";
                SensorTelemetryDto initialDto = buildScenarioTelemetry(ctx, "NORMAL");
                evaluateAndEnforceThresholds(initialDto, ctx);
                ctx.lastFallbackTelemetrySent = System.currentTimeMillis();
            } catch (Exception e) {
                log.debug("[MQTT] Initial telemetry seed skipped for {}: {}", batchCode, e.getMessage());
            }
        }

        return otaPayload;
    }

    public void recordPreCoolOrDoorSample(String batchCode, boolean doorOpenNow, boolean isTransitNow) {
        if (batchCode == null || batchCode.isBlank()) {
            return;
        }
        ActiveTripContext ctx = resolveOrCreateTripContext(batchCode);
        ctx.isInTransit = isTransitNow;
        ctx.doorOpen = doorOpenNow;
        ctx.loadingConfirmed = true;
        ctx.currentPhase = isTransitNow ? "IN_TRANSIT" : "PRE_COOL";
        if (doorOpenNow && isTransitNow) {
            boolean isHot = "DELI_HOT".equalsIgnoreCase(normalizeCategoryAlias(ctx.categoryCode));
            ctx.chamberTempDrift = isHot ? Math.min(-6.5, ctx.chamberTempDrift - 4.2) : Math.max(4.5, ctx.chamberTempDrift + 3.8);
        }
        SensorTelemetryDto dto = buildScenarioTelemetry(ctx, "NORMAL");
        dto.setDoorOpen(doorOpenNow);
        dto.setTimestamp(Instant.now());
        evaluateAndEnforceThresholds(dto, ctx);
        ctx.lastFallbackTelemetrySent = System.currentTimeMillis();
    }

    public void syncDoorStateToEsp32(String deviceId, String batchCode, boolean doorOpenNow, boolean isLoadingPhase) {
        ActiveTripContext ctx = (batchCode != null && !batchCode.isBlank()) ? activeTrips.get(batchCode) : null;
        if (ctx != null) {
            ctx.doorOpen = doorOpenNow;
            ctx.currentPhase = isLoadingPhase ? "DOOR_LOADING" : (ctx.isInTransit ? "IN_TRANSIT" : "PRE_COOL");
        }
        if (deviceId == null || deviceId.isBlank() || "NULL".equalsIgnoreCase(deviceId.trim())) {
            return;
        }
        Map<String, Object> cmdMap = new LinkedHashMap<>();
        cmdMap.put("command", doorOpenNow ? "DOOR_OPEN" : "DOOR_CLOSE");
        cmdMap.put("action", doorOpenNow ? "DOOR_OPEN" : "DOOR_CLOSE");
        cmdMap.put("door_open", doorOpenNow);
        cmdMap.put("loading_phase", isLoadingPhase);
        if (batchCode != null) {
            cmdMap.put("batch_code", batchCode);
        }
        try {
            String json = objectMapper.writeValueAsString(cmdMap);
            publishRelayHardwareCommand(deviceId, json, false, false);
        } catch (Exception ignored) {
        }
    }

    public void resetEsp32ToStandby(String deviceId) {
        resetEsp32ToStandby(deviceId, null);
    }

    public void resetEsp32ToStandby(String deviceId, String batchCode) {
        String resolvedDevId = deviceId;
        if (batchCode != null && !batchCode.isBlank()) {
            ActiveTripContext removed = activeTrips.remove(batchCode);
            if ((resolvedDevId == null || resolvedDevId.isBlank()) && removed != null) {
                resolvedDevId = removed.deviceId;
            }
            if (batchCode.equalsIgnoreCase(latestOtaBatchCode)) {
                latestOtaBatchCode = activeTrips.keySet().stream().findFirst().orElse(null);
            }
        } else if (deviceId != null && !deviceId.isBlank()) {
            activeTrips.entrySet().removeIf(e -> deviceId.equalsIgnoreCase(e.getValue().deviceId));
            if (activeTrips.isEmpty()) {
                latestOtaBatchCode = null;
            }
        }
        String devId = (resolvedDevId != null && !resolvedDevId.isBlank()) ? resolvedDevId.trim() : "";
        if (devId.isEmpty() || "NULL".equalsIgnoreCase(devId) || "SENSOR-STORAGE-FARM".equalsIgnoreCase(devId)) {
            return;
        }
        String devKey = devId.toUpperCase();
        manualRelayOverrideByDevice.remove(devKey);
        autoCoolingByDevice.remove(devKey);
        Map<String, Object> standbyPayload = new LinkedHashMap<>();
        standbyPayload.put("command", "END_TRIP");
        standbyPayload.put("action", "STANDBY");
        standbyPayload.put("device_id", devId);
        if (batchCode != null) {
            standbyPayload.put("batch_code", batchCode);
        }
        String cmdTopic = "smartchain/device/" + devId + "/cmd";
        try {
            if (mqttClient != null && mqttClient.isConnected()) {
                byte[] bytes = objectMapper.writeValueAsBytes(standbyPayload);
                MqttMessage cmdMsg = new MqttMessage(bytes);
                cmdMsg.setQos(1);
                mqttClient.publish(cmdTopic, cmdMsg);
                log.info("[MQTT] Reset ESP32 {} to STANDBY mode (batch={}).", devId, batchCode);
            }
        } catch (Exception e) {
            log.warn("[MQTT] Failed to send STANDBY command: {}", e.getMessage());
        }
        messagingTemplate.convertAndSend("/topic/ota-sync", standbyPayload);
    }

    private SensorTelemetryDto buildScenarioTelemetry(ActiveTripContext ctx, String scenario) {
        SensorTelemetryDto dto = new SensorTelemetryDto();
        dto.setDeviceId(ctx.deviceId != null ? ctx.deviceId : deriveDeviceId(null, ctx.vehicleId, ctx.batchCode));
        dto.setVehicleId(ctx.vehicleId);
        dto.setBatchCode(ctx.batchCode);
        dto.setCategoryCode(ctx.categoryCode);
        dto.setProductName(ctx.productName);
        dto.setWeightKg(ctx.weightKg > 0 ? ctx.weightKg : 0.0);
        dto.setTimestamp(Instant.now());

        double[] pos = calculateRoutePosition(ctx);
        dto.setLatitude(pos[0]);
        dto.setLongitude(pos[1]);

        String normCat = normalizeCategoryAlias(ctx.categoryCode);
        ctx.categoryCode = normCat;
        dto.setCategoryCode(normCat);
        StorageProfile profile = profileRepository.findById(normCat).orElse(null);

        switch (scenario) {
            case "DEMO2_VEG_CHILLING_INJURY":
                dto.setTemperature(3.0);
                dto.setHumidity(88.5);
                dto.setGasType(profile != null ? profile.getGasType() : "C2H4");
                dto.setGasPpm(16.0);
                dto.setDoorOpen(false);
                break;

            case "DEMO3_SEAFOOD_GAS":
                dto.setTemperature(5.8);
                dto.setHumidity(93.0);
                dto.setGasType(profile != null ? profile.getGasType() : "TMA");
                dto.setGasPpm(42.5);
                dto.setDoorOpen(false);
                break;

            case "DEMO4_FROZEN_DEFROST":
                dto.setTemperature(-10.0);
                dto.setHumidity(78.0);
                dto.setGasType("NONE");
                dto.setGasPpm(0.0);
                dto.setDoorOpen(true);
                break;

            default:
                if (profile != null) {
                    long tMs = System.currentTimeMillis();
                    double minT = profile.getMinTemp() != null ? profile.getMinTemp() : 0.0;
                    double maxT = profile.getMaxTemp() != null ? profile.getMaxTemp() : 4.0;
                    double midTemp = (minT + maxT) / 2.0;
                    double halfBandT = Math.max(0.6, (maxT - minT) / 2.0);
                    double waveAmpT = Math.min(0.14, halfBandT * 0.08);

                    if (ctx.doorOpen && ctx.isInTransit) {
                        if ("DELI_HOT".equalsIgnoreCase(normCat)) {
                            ctx.chamberTempDrift = Math.max(-35.0, ctx.chamberTempDrift - 1.5);
                        } else {
                            ctx.chamberTempDrift = Math.min(13.0, ctx.chamberTempDrift + 0.85);
                        }
                    } else if (ctx.chamberTempDrift != 0.0) {
                        ctx.chamberTempDrift *= 0.72;
                        if (Math.abs(ctx.chamberTempDrift) < 0.08) {
                            ctx.chamberTempDrift = 0.0;
                        }
                    }

                    double tempWave = Math.sin(tMs / 36000.0) * waveAmpT
                            + Math.cos(tMs / 82000.0) * (waveAmpT * 0.35)
                            + ((telemetryJitterRng.nextDouble() - 0.5) * Math.min(0.05, halfBandT * 0.03));
                    dto.setTemperature(Math.round((midTemp + ctx.chamberTempDrift + tempWave) * 100.0) / 100.0);

                    double minH = profile.getMinHumidity() != null ? profile.getMinHumidity() : 80.0;
                    double maxH = profile.getMaxHumidity() != null ? profile.getMaxHumidity() : 90.0;
                    double midHum = (minH + maxH) / 2.0;
                    double humWave = Math.cos(tMs / 40000.0) * 0.55
                            + Math.sin(tMs / 85000.0) * 0.25
                            + ((telemetryJitterRng.nextDouble() - 0.5) * 0.22);
                    double rawHum = Math.max(0.0, Math.min(100.0, midHum + humWave));
                    dto.setHumidity(Math.round(rawHum * 10.0) / 10.0);

                    dto.setGasType(profile.getGasType());
                    if ("NONE".equalsIgnoreCase(profile.getGasType()) || profile.getMaxGas() == null
                            || profile.getMaxGas() <= 0) {
                        dto.setGasPpm(0.0);
                    } else {
                        double safeGasCenter = Math.min(profile.getMaxGas() * 0.22, 4.2);
                        double gasWave = Math.sin(tMs / 35000.0) * (safeGasCenter * 0.10)
                                + ((telemetryJitterRng.nextDouble() - 0.5) * 0.16)
                                + (ctx.doorOpen && ctx.isInTransit ? 2.4 : 0.0);
                        dto.setGasPpm(Math.max(0.4, Math.round((safeGasCenter + gasWave) * 10.0) / 10.0));
                    }
                } else {
                    dto.setTemperature(2.0);
                    dto.setHumidity(86.0);
                    dto.setGasType("NONE");
                    dto.setGasPpm(0.0);
                }
                dto.setDoorOpen(ctx.doorOpen && ctx.isInTransit);
                break;
        }
        return dto;
    }

    @Override
    public void connectionLost(Throwable cause) {
        log.warn("[MQTT] Connection lost: {}", cause != null ? cause.getMessage() : "unknown");
    }

    private Double sanitizeFinite(Double v) {
        return (v != null && Double.isFinite(v)) ? v : null;
    }

    @Override
    public void messageArrived(String topic, MqttMessage message) {
        try {
            String jsonPayload = new String(message.getPayload(), StandardCharsets.UTF_8);
            JsonNode root = objectMapper.readTree(jsonPayload);
            if (root == null || !root.isObject() || root.hasNonNull("command")
                    || "SIMULATED_HEARTBEAT".equalsIgnoreCase(root.path("source").asText(""))) {
                return;
            }
            SensorTelemetryDto telemetry = objectMapper.treeToValue(root, SensorTelemetryDto.class);

            if (telemetry == null || telemetry.getTemperature() == null
                    || !Double.isFinite(telemetry.getTemperature())
                    || "STANDBY".equalsIgnoreCase(telemetry.getBatchCode())) {
                log.debug("[MQTT] Ignoring non-telemetry/NaN/STANDBY payload: {}", jsonPayload);
                return;
            }
            telemetry.setHumidity(sanitizeFinite(telemetry.getHumidity()));
            telemetry.setGasPpm(sanitizeFinite(telemetry.getGasPpm()));
            telemetry.setWeightKg(sanitizeFinite(telemetry.getWeightKg()));
            telemetry.setLatitude(sanitizeFinite(telemetry.getLatitude()));
            telemetry.setLongitude(sanitizeFinite(telemetry.getLongitude()));

            log.info("[MQTT Inbound Real ESP32] Topic: {} -> Payload: {}", topic, jsonPayload);

            String resolvedCode = telemetry.getBatchCode() != null ? telemetry.getBatchCode().trim() : "";
            ActiveTripContext ctx = null;
            if (!resolvedCode.isEmpty() && !"null".equalsIgnoreCase(resolvedCode)) {
                Optional<FoodBatchDocument> batchOpt = blockchainLedgerService.findBatchByCode(resolvedCode);
                if (batchOpt.isEmpty()) {
                    activeTrips.remove(resolvedCode);
                    log.debug("[MQTT] Ignoring telemetry for unknown/deleted batch {}", resolvedCode);
                    return;
                }
                FoodBatchDocument foundBatch = batchOpt.get();
                String st = foundBatch.getStatus() != null ? foundBatch.getStatus().trim().toUpperCase() : "";
                boolean chamberLoaded = ("READY_FOR_PICKUP".equals(st) || "ASSIGNED_PENDING".equals(st))
                        && (Boolean.TRUE.equals(foundBatch.getTransportJourney().get("door_open"))
                                || Boolean.TRUE.equals(foundBatch.getTransportJourney().get("loading_confirmed")));
                if (!"IN_TRANSIT".equals(st) && !chamberLoaded) {
                    activeTrips.remove(resolvedCode);
                    log.debug("[MQTT] Stopping stale telemetry ingestion for non-active batch {} ({})", resolvedCode,
                            st);
                    return;
                }
                ctx = resolveOrCreateTripContext(resolvedCode);
            } else if (telemetry.getDeviceId() != null && !telemetry.getDeviceId().isBlank()) {
                String incomingDev = telemetry.getDeviceId().trim();
                List<ActiveTripContext> matches = activeTrips.values().stream()
                        .filter(c -> incomingDev.equalsIgnoreCase(c.deviceId))
                        .toList();
                if (matches.size() == 1) {
                    ctx = matches.get(0);
                    Optional<FoodBatchDocument> batchOpt = blockchainLedgerService.findBatchByCode(ctx.batchCode);
                    FoodBatchDocument foundBatch = batchOpt.orElse(null);
                    String st = foundBatch != null && foundBatch.getStatus() != null
                            ? foundBatch.getStatus().trim().toUpperCase()
                            : "";
                    boolean chamberLoaded = foundBatch != null
                            && ("READY_FOR_PICKUP".equals(st) || "ASSIGNED_PENDING".equals(st))
                            && (Boolean.TRUE.equals(foundBatch.getTransportJourney().get("door_open"))
                                    || Boolean.TRUE.equals(foundBatch.getTransportJourney().get("loading_confirmed")));
                    if (!"IN_TRANSIT".equals(st) && !chamberLoaded) {
                        activeTrips.remove(ctx.batchCode);
                        return;
                    }
                    telemetry.setBatchCode(ctx.batchCode);
                    telemetry.setCategoryCode(ctx.categoryCode);
                }
            }
            if (ctx == null) {
                log.debug("[MQTT] Ignoring telemetry without resolvable active IN_TRANSIT trip");
                return;
            }
            ctx.lastRealTelemetryReceived = System.currentTimeMillis();

            if (telemetry.getDeviceId() == null || telemetry.getDeviceId().isBlank()) {
                telemetry.setDeviceId(ctx.deviceId);
            }
            if (telemetry.getVehicleId() == null || telemetry.getVehicleId().isBlank()) {
                telemetry.setVehicleId(ctx.vehicleId);
            }
            if (ctx.weightKg > 0 && (telemetry.getWeightKg() == null || telemetry.getWeightKg() <= 0.0)) {
                telemetry.setWeightKg(ctx.weightKg);
            }

            if (telemetry.getLatitude() == null || telemetry.getLongitude() == null
                    || (telemetry.getLatitude() == 0.0 && telemetry.getLongitude() == 0.0)) {
                double[] pos = calculateRoutePosition(ctx);
                telemetry.setLatitude(pos[0]);
                telemetry.setLongitude(pos[1]);
            }

            if (telemetry.getTimestamp() == null
                    || telemetry.getTimestamp().isBefore(Instant.parse("2020-01-01T00:00:00Z"))) {
                telemetry.setTimestamp(Instant.now());
            }

            evaluateAndEnforceThresholds(telemetry, ctx);
        } catch (Exception e) {
            log.error("[MQTT] Failed to parse incoming telemetry: {}", e.getMessage());
        }
    }

    public synchronized void recordUnauthorizedDoorViolation(FoodBatchDocument batch, String driverName,
            String vehiclePlate, String source, Double tempC) {
        if (batch == null || batch.getBatchCode() == null) {
            return;
        }
        String batchCode = batch.getBatchCode();
        ActiveTripContext ctx = activeTrips.get(batchCode);
        if (ctx != null) {
            ctx.lastDoorViolationLoggedAtMs = System.currentTimeMillis();
            ctx.lastObservedDoorOpen = true;
        }
        Map<String, Object> tj = batch.getTransportJourney();
        if (tj == null) {
            tj = new LinkedHashMap<>();
            batch.setTransportJourney(tj);
        }
        String resolvedDriver = (driverName != null && !driverName.isBlank()) ? driverName.trim()
                : (tj.get("driver_name") != null ? String.valueOf(tj.get("driver_name")).trim() : "");
        String resolvedPlate = (vehiclePlate != null && !vehiclePlate.isBlank()) ? vehiclePlate.trim()
                : (tj.get("vehicle_plate") != null ? String.valueOf(tj.get("vehicle_plate")).trim() : "");

        String nowIso = Instant.now().toString();
        Map<String, Object> entry = new LinkedHashMap<>();
        entry.put("timestamp", nowIso);
        entry.put("batchCode", batchCode);
        entry.put("driverName", resolvedDriver);
        entry.put("vehiclePlate", resolvedPlate);
        entry.put("source", source != null && !source.isBlank() ? source : "WEB_FORCE_OPEN");
        if (tempC != null) {
            entry.put("temperatureC", Math.round(tempC * 10.0) / 10.0);
        }
        entry.put("reason", "Mở cửa thùng xe khi đang vận chuyển nhưng chưa được Quản trị viên phê duyệt");

        List<Map<String, Object>> batchViolations = new ArrayList<>();
        Object existingObj = tj.get("door_violations");
        if (existingObj instanceof List<?> list) {
            for (Object o : list) {
                if (o instanceof Map<?, ?> m) {
                    Map<String, Object> copy = new LinkedHashMap<>();
                    m.forEach((k, v) -> copy.put(String.valueOf(k), v));
                    batchViolations.add(copy);
                }
            }
        }
        batchViolations.add(entry);
        tj.put("door_violations", batchViolations);
        tj.put("has_unauthorized_door_violation", true);
        tj.put("unauthorized_door_open_count", batchViolations.size());
        tj.put("last_unauthorized_door_open_at", nowIso);
        blockchainLedgerService.saveFoodBatch(batch);

        if (userRepository != null) {
            try {
                String normDriver = resolvedDriver.toLowerCase(Locale.ROOT);
                String normPlate = resolvedPlate.replaceAll("[^a-zA-Z0-9]", "").toUpperCase(Locale.ROOT);
                for (User u : userRepository.findAll()) {
                    String roleName = u.getRole() != null ? u.getRole().getRoleName() : "";
                    if (!"LOGISTICS_DRIVER".equalsIgnoreCase(roleName)) {
                        continue;
                    }
                    boolean matchName = !normDriver.isEmpty() && (
                            (u.getUsername() != null && u.getUsername().equalsIgnoreCase(normDriver))
                            || (u.getFullName() != null && u.getFullName().trim().equalsIgnoreCase(resolvedDriver)));
                    String entityNorm = u.getAssignedEntity() != null
                            ? u.getAssignedEntity().replaceAll("[^a-zA-Z0-9]", "").toUpperCase(Locale.ROOT)
                            : "";
                    boolean matchPlate = !normPlate.isEmpty() && !entityNorm.isEmpty() && entityNorm.contains(normPlate);
                    if (matchName || matchPlate) {
                        int prevCount = u.getViolationCount() != null ? u.getViolationCount() : 0;
                        u.setViolationCount(prevCount + 1);
                        List<Map<String, Object>> userLogs = new ArrayList<>();
                        if (u.getViolationLogsJson() != null && !u.getViolationLogsJson().isBlank()) {
                            try {
                                userLogs = objectMapper.readValue(
                                        u.getViolationLogsJson(),
                                        new TypeReference<List<Map<String, Object>>>() {});
                            } catch (Exception ignored) {
                            }
                        }
                        userLogs.add(0, entry);
                        if (userLogs.size() > 50) {
                            userLogs = new ArrayList<>(userLogs.subList(0, 50));
                        }
                        u.setViolationLogsJson(objectMapper.writeValueAsString(userLogs));
                        userRepository.save(u);
                        break;
                    }
                }
            } catch (Exception e) {
                log.warn("[DOOR-VIOLATION] Unable to persist violation on driver user: {}", e.getMessage());
            }
        }
    }

    public void evaluateAndEnforceThresholds(SensorTelemetryDto dto) {
        evaluateAndEnforceThresholds(dto, null);
    }

    private void publishRelayHardwareCommand(String deviceId, String commandJson, boolean isAutoTrigger,
            boolean turnOn) {
        if (deviceId == null || deviceId.isBlank())
            return;
        String dev = deviceId.trim();
        String devKey = dev.toUpperCase();
        if (isAutoTrigger) {
            autoCoolingByDevice.put(devKey, turnOn);
            activeTrips.values().stream()
                    .filter(c -> dev.equalsIgnoreCase(c.deviceId) || dev.equalsIgnoreCase(c.batchCode))
                    .forEach(c -> c.autoCoolingActive = turnOn);
        }
        try {
            if (mqttClient != null && mqttClient.isConnected()) {
                byte[] cmdBytes = (commandJson != null ? commandJson : "").getBytes(StandardCharsets.UTF_8);
                MqttMessage msg = new MqttMessage(cmdBytes);
                msg.setQos(1);
                mqttClient.publish("smartchain/device/" + dev + "/cmd", msg);
            }
        } catch (MqttException e) {
            log.warn("[MQTT-DOWNLINK] Failed downlink to {}: {}", dev, e.getMessage());
        }
    }

    private void evaluateAndEnforceThresholds(SensorTelemetryDto dto, ActiveTripContext ctx) {
        if (dto == null)
            return;
        dto.setTemperature(sanitizeFinite(dto.getTemperature()));
        dto.setHumidity(sanitizeFinite(dto.getHumidity()));
        dto.setGasPpm(sanitizeFinite(dto.getGasPpm()));
        dto.setWeightKg(sanitizeFinite(dto.getWeightKg()));
        dto.setLatitude(sanitizeFinite(dto.getLatitude()));
        dto.setLongitude(sanitizeFinite(dto.getLongitude()));
        if (dto.getTimestamp() == null) {
            dto.setTimestamp(Instant.now());
        }

        String catCode = normalizeCategoryAlias(dto.getCategoryCode());
        dto.setCategoryCode(catCode);
        Optional<StorageProfile> profileOpt = profileRepository.findById(catCode);
        String rawDev = dto.getDeviceId() != null && !dto.getDeviceId().isBlank() ? dto.getDeviceId()
                : (ctx != null && ctx.deviceId != null ? ctx.deviceId
                        : deriveDeviceId(null, dto.getVehicleId(), dto.getBatchCode()));
        String resolvedDevKey = rawDev != null ? rawDev.trim().toUpperCase() : "";
        boolean relayOverride = (ctx != null && ctx.manualRelayOverride)
                || Boolean.TRUE.equals(manualRelayOverrideByDevice.getOrDefault(resolvedDevKey, false));
        boolean relayCoolingActive = Boolean.TRUE.equals(dto.getRelayCooling()) || relayOverride;

        if (dto.getTemperature() == null) {
            dto.setAlertTriggered("SENSOR_FAULT_NAN");
            dto.setIsBreached(false);
            dto.setRelayCooling(relayCoolingActive);
        } else if (profileOpt.isPresent()) {
            StorageProfile profile = profileOpt.get();
            boolean tempHigh = dto.getTemperature() != null && profile.getMaxTemp() != null
                    && dto.getTemperature() > profile.getMaxTemp();
            boolean tempLow = dto.getTemperature() != null && profile.getMinTemp() != null
                    && dto.getTemperature() < profile.getMinTemp();
            boolean humHigh = dto.getHumidity() != null && profile.getMaxHumidity() != null
                    && dto.getHumidity() > profile.getMaxHumidity();
            boolean humLow = dto.getHumidity() != null && profile.getMinHumidity() != null
                    && dto.getHumidity() < profile.getMinHumidity();
            boolean gasHigh = dto.getGasPpm() != null && profile.getMaxGas() != null
                    && !"NONE".equalsIgnoreCase(profile.getGasType())
                    && dto.getGasPpm() > profile.getMaxGas();
            boolean isPreDepartureDockLoading = ctx != null && !ctx.isInTransit;
            boolean rawDoorOpen = Boolean.TRUE.equals(dto.getDoorOpen());
            boolean doorOpen = rawDoorOpen && !isPreDepartureDockLoading;
            if (!rawDoorOpen && ctx != null) {
                ctx.lastObservedDoorOpen = false;
            }

            if (tempHigh || tempLow || humHigh || humLow || gasHigh || doorOpen) {
                String breachType = "THRESHOLD_BREACH";
                if (tempLow && "VEG_FRUIT".equalsIgnoreCase(catCode)) {
                    breachType = "CHILLING_INJURY_RISK (Tổn thương lạnh Rau củ < " + profile.getMinTemp() + "°C)";
                } else if (tempHigh && "DEEP_FROZEN".equalsIgnoreCase(catCode)) {
                    breachType = "DEFROST_HAZARD (Nguy cơ rã đông > " + profile.getMaxTemp() + "°C)";
                } else if (tempLow && "DELI_HOT".equalsIgnoreCase(catCode)) {
                    breachType = "BACTERIAL_GROWTH_ZONE (Thực phẩm nóng < " + profile.getMinTemp() + "°C)";
                } else if (gasHigh) {
                    breachType = "SPOILAGE_GAS_BREACH (" + profile.getGasType() + " > " + profile.getMaxGas() + " ppm)";
                } else if (tempHigh) {
                    breachType = "HIGH_TEMP_BREACH (> " + profile.getMaxTemp() + "°C)";
                } else if (humHigh || humLow) {
                    breachType = "HUMIDITY_BREACH (Độ ẩm " + dto.getHumidity() + "% ngoài dải "
                            + profile.getMinHumidity() + "%–" + profile.getMaxHumidity() + "%)";
                } else if (doorOpen) {
                    breachType = "CONTAINER_DOOR_OPEN (Mở cửa thùng lạnh)";
                }
                dto.setAlertTriggered(breachType);
                dto.setIsBreached(true);

                dto.setRelayCooling(relayCoolingActive);

                redisPolyglotService.incrementRiskScore(catCode, dto.getBatchCode(), 10.0);

                String hwDriverName = null;
                String hwVehiclePlate = dto.getVehicleId();
                boolean newlyLoggedHardwareDoorViolation = false;
                if (doorOpen && ctx != null && ctx.isInTransit && ctx.progress < 0.99 && !ctx.lastObservedDoorOpen
                        && (System.currentTimeMillis() - ctx.lastDoorViolationLoggedAtMs > 15000L)) {
                    Optional<FoodBatchDocument> hwBatchOpt = blockchainLedgerService.findBatchByCode(dto.getBatchCode());
                    if (hwBatchOpt.isPresent()) {
                        FoodBatchDocument hwBatch = hwBatchOpt.get();
                        Map<String, Object> tj = hwBatch.getTransportJourney();
                        String reqSt = tj != null && tj.get("door_request_status") != null
                                ? String.valueOf(tj.get("door_request_status")).trim().toUpperCase()
                                : "NONE";
                        boolean webApprovedOrAlreadyOpen = "APPROVED".equals(reqSt)
                                || "CONSUMED".equals(reqSt)
                                || (tj != null && Boolean.TRUE.equals(tj.get("door_open")));
                        if (!webApprovedOrAlreadyOpen) {
                            hwDriverName = tj != null && tj.get("driver_name") != null
                                    ? String.valueOf(tj.get("driver_name")).trim()
                                    : "";
                            if (tj != null && tj.get("vehicle_plate") != null
                                    && !String.valueOf(tj.get("vehicle_plate")).isBlank()) {
                                hwVehiclePlate = String.valueOf(tj.get("vehicle_plate")).trim();
                            }
                            if (tj != null) {
                                tj.put("door_open", true);
                            }
                            recordUnauthorizedDoorViolation(hwBatch, hwDriverName, hwVehiclePlate,
                                    "HARDWARE_REED_SWITCH", dto.getTemperature());
                            blockchainLedgerService.mintBlock(
                                    hwBatch.getBatchCode(),
                                    "UNAUTHORIZED_DOOR_OPEN_BREACH",
                                    (hwDriverName.isEmpty() ? "Tài xế" : hwDriverName)
                                            + (hwVehiclePlate != null && !hwVehiclePlate.isBlank()
                                                    ? " (" + hwVehiclePlate + ")"
                                                    : ""),
                                    "LOGISTICS_DRIVER",
                                    Map.of(
                                            "alert", "Cảnh báo cảm biến cửa mở thùng xe trái phép khi chưa tới đích",
                                            "driverName", hwDriverName,
                                            "vehiclePlate", hwVehiclePlate != null ? hwVehiclePlate : "",
                                            "source", "HARDWARE_REED_SWITCH",
                                            "timestamp", Instant.now().toString()),
                                    cassandraTelemetryService.buildMerkleLeavesForBatch(hwBatch.getBatchCode()));
                            newlyLoggedHardwareDoorViolation = true;
                        }
                    }
                    ctx.lastObservedDoorOpen = true;
                }

                Map<String, Object> alertMsg = new LinkedHashMap<>();
                alertMsg.put("batchCode", dto.getBatchCode());
                alertMsg.put("deviceId", dto.getDeviceId());
                alertMsg.put("vehicleId", hwVehiclePlate != null ? hwVehiclePlate : dto.getVehicleId());
                alertMsg.put("vehiclePlate", hwVehiclePlate != null ? hwVehiclePlate : dto.getVehicleId());
                if (hwDriverName != null && !hwDriverName.isBlank()) {
                    alertMsg.put("driverName", hwDriverName);
                }
                if (newlyLoggedHardwareDoorViolation) {
                    alertMsg.put("event", "UNAUTHORIZED_DOOR_OPEN");
                    alertMsg.put("message", "Cảnh báo khẩn cấp: Cảm biến phát hiện mở cửa thùng xe lô "
                            + dto.getBatchCode() + " khi chưa được Admin phê duyệt!");
                }
                alertMsg.put("categoryCode", catCode);
                alertMsg.put("breachType", breachType);
                alertMsg.put("currentTemp", dto.getTemperature());
                alertMsg.put("currentHumidity", dto.getHumidity());
                alertMsg.put("allowedRange", profile.getMinTemp() + "°C .. " + profile.getMaxTemp() + "°C");
                alertMsg.put("allowedHumidityRange",
                        profile.getMinHumidity() + "% .. " + profile.getMaxHumidity() + "%");
                alertMsg.put("currentGasPpm", dto.getGasPpm());
                alertMsg.put("gasLimitPpm", profile.getMaxGas());
                alertMsg.put("relayAutoActivated", dto.getRelayCooling());
                alertMsg.put("timestamp", Instant.now().toString());
                messagingTemplate.convertAndSend("/topic/alerts", alertMsg);
            } else {
                dto.setAlertTriggered("NORMAL");
                dto.setIsBreached(false);
                dto.setRelayCooling(relayCoolingActive);
            }
        } else {
            dto.setAlertTriggered("MISSING_PROFILE");
            dto.setIsBreached(false);
            dto.setRelayCooling(relayCoolingActive);
        }

        try {
            redisPolyglotService.cacheLatestTelemetry(dto.getBatchCode(), objectMapper.writeValueAsString(dto));
        } catch (Exception ignored) {
        }

        cassandraTelemetryService.appendTelemetryRow(dto);
        messagingTemplate.convertAndSend("/topic/telemetry", dto);
    }

    public void sendDownlinkCommand(String deviceId, String commandJson) {
        String upper = commandJson != null ? commandJson.toUpperCase() : "";
        boolean relayOn = upper.contains("RELAY_ON") || upper.contains("COOLING_ON");
        boolean relayOff = upper.contains("RELAY_OFF") || upper.contains("COOLING_OFF");
        String normalizedJson = commandJson;
        if (relayOn && !upper.contains("RELAY_ON")) {
            normalizedJson = commandJson.replace("COOLING_ON", "RELAY_ON");
        } else if (relayOff && !upper.contains("RELAY_OFF")) {
            normalizedJson = commandJson.replace("COOLING_OFF", "RELAY_OFF");
        }
        if (deviceId != null && !deviceId.isBlank()) {
            String devKey = deviceId.trim().toUpperCase();
            if (relayOn) {
                manualRelayOverrideByDevice.put(devKey, true);
                autoCoolingByDevice.put(devKey, false);
            } else if (relayOff) {
                manualRelayOverrideByDevice.put(devKey, false);
                autoCoolingByDevice.put(devKey, false);
            }
            activeTrips.values().stream()
                    .filter(c -> deviceId.equalsIgnoreCase(c.deviceId) || deviceId.equalsIgnoreCase(c.batchCode))
                    .forEach(c -> {
                        if (relayOn) {
                            c.manualRelayOverride = true;
                            c.autoCoolingActive = false;
                        } else if (relayOff) {
                            c.manualRelayOverride = false;
                            c.autoCoolingActive = false;
                        }
                    });
        }
        publishRelayHardwareCommand(deviceId, normalizedJson, false, relayOn);
    }

    private double[] extractCoords(Object rawObj, java.util.function.Supplier<double[]> fallbackSupplier) {
        if (rawObj instanceof List<?> list && list.size() >= 2
                && list.get(0) instanceof Number lat && list.get(1) instanceof Number lng) {
            return new double[] { lat.doubleValue(), lng.doubleValue() };
        }
        return fallbackSupplier.get();
    }

    @Override
    public void deliveryComplete(IMqttDeliveryToken token) {
    }

    @PreDestroy
    public void disconnect() {
        try {
            if (mqttClient != null && mqttClient.isConnected()) {
                mqttClient.disconnect();
            }
        } catch (MqttException ignored) {
        }
    }
}
