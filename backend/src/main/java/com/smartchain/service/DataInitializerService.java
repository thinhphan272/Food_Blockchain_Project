package com.smartchain.service;

import com.smartchain.dto.SensorTelemetryDto;
import com.smartchain.entity.Role;
import com.smartchain.entity.StorageProfile;
import com.smartchain.entity.User;
import com.smartchain.model.BlockchainBlock;
import com.smartchain.model.FoodBatchDocument;
import com.smartchain.repository.mysql.OrderItemRepository;
import com.smartchain.repository.mysql.RoleRepository;
import com.smartchain.repository.mysql.StorageProfileRepository;
import com.smartchain.repository.mysql.UserRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.CommandLineRunner;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.*;
import java.util.stream.Collectors;

@Service
public class DataInitializerService implements CommandLineRunner {

    private static final Logger log = LoggerFactory.getLogger(DataInitializerService.class);

    private final RoleRepository roleRepository;
    private final UserRepository userRepository;
    private final StorageProfileRepository profileRepository;
    private final OrderItemRepository orderItemRepository;
    private final PasswordEncoder passwordEncoder;
    private final RedisPolyglotService redisPolyglotService;
    private final BlockchainLedgerService blockchainLedgerService;
    private final CassandraTelemetryService cassandraTelemetryService;
    private final Neo4jSupplyChainService neo4jSupplyChainService;
    private final AiShelfLifePredictionService aiShelfLifePredictionService;

    public DataInitializerService(RoleRepository roleRepository,
            UserRepository userRepository,
            StorageProfileRepository profileRepository,
            OrderItemRepository orderItemRepository,
            PasswordEncoder passwordEncoder,
            RedisPolyglotService redisPolyglotService,
            BlockchainLedgerService blockchainLedgerService,
            CassandraTelemetryService cassandraTelemetryService,
            Neo4jSupplyChainService neo4jSupplyChainService,
            AiShelfLifePredictionService aiShelfLifePredictionService) {
        this.roleRepository = roleRepository;
        this.userRepository = userRepository;
        this.profileRepository = profileRepository;
        this.orderItemRepository = orderItemRepository;
        this.passwordEncoder = passwordEncoder;
        this.redisPolyglotService = redisPolyglotService;
        this.blockchainLedgerService = blockchainLedgerService;
        this.cassandraTelemetryService = cassandraTelemetryService;
        this.neo4jSupplyChainService = neo4jSupplyChainService;
        this.aiShelfLifePredictionService = aiShelfLifePredictionService;
    }

    private transient boolean resetDemoUsersMode = false;

    @Override
    public void run(String... args) {
        boolean forceReset = "true".equalsIgnoreCase(System.getenv("SMARTCHAIN_RESET_DB"))
                || "true".equalsIgnoreCase(System.getProperty("smartchain.resetDb"));
        this.resetDemoUsersMode = forceReset;
        if (forceReset) {
            log.warn("[DATA-RESET] SMARTCHAIN_RESET_DB=true detected. Wiping all 5 databases for a clean canonical reset...");
            orderItemRepository.deleteAll();
            blockchainLedgerService.purgeAllOperationalData();
            cassandraTelemetryService.clearAllTelemetry();
            neo4jSupplyChainService.purgeAllGraphData();
            redisPolyglotService.purgeAllOperationalState();
        }
        initMySqlRolesAndUsers();
        this.resetDemoUsersMode = false;
        initMySqlAndRedisStorageProfiles();
        blockchainLedgerService.loadExistingFromMongo();
        cassandraTelemetryService.loadExistingFromMongo();
        initPolyglotBatchesBlockchainCassandraAndNeo4j();
        reconcileBatchConsistency();
        upgradeAllLegacyBlockchainSchemas();
        reconcileLegacyBlockchainChains();
        neo4jSupplyChainService.hydrateIfEmptyFromBatches(blockchainLedgerService.findAllBatches());
        hydrateRedisFromPersistedState();
        log.info("================================================================================");
        log.info("  SMARTCHAIN POLYGLOT 5-DB ENGINE READY ON PORT 8080 (ONLINE / HYBRID MODE)");
        log.info("  Demo Accounts (Password: '123'): admin, farm_dalat, qc_gate, driver_01,");
        log.info("                                   shelf_staff, pos_01, customer");
        log.info("================================================================================");
    }

    private void initMySqlRolesAndUsers() {
        Map<String, String> roleDefs = new LinkedHashMap<>();
        roleDefs.put("ADMIN", "Quản trị viên Hệ thống & Thiết lập Ngưỡng Bảo quản Động");
        roleDefs.put("PRODUCER", "Nông trại / Nhà máy Chế biến & Đóng gói Gốc");
        roleDefs.put("QC_INSPECTOR", "Kiểm định viên Chất lượng & Cổng Tiếp nhận KCS (QA/QC)");
        roleDefs.put("LOGISTICS_DRIVER", "Tài xế Xe tải Lạnh Đa Vùng Nhiệt (IoT Cold-Chain)");
        roleDefs.put("SHELF_OPERATOR", "Nhân viên Quản lý Kệ hàng & Tối ưu hạn dùng FEFO");
        roleDefs.put("CASHIER", "Thu ngân Quầy POS (Kiểm khóa phân tán Redlock & Hủy tem QR)");
        roleDefs.put("CONSUMER", "Khách hàng Tiêu dùng Quét mã QR Truy xuất Nguồn gốc");

        Map<String, Role> savedRoles = new HashMap<>();
        for (Map.Entry<String, String> entry : roleDefs.entrySet()) {
            Role role = roleRepository.findByRoleName(entry.getKey())
                    .orElseGet(() -> roleRepository.save(new Role(entry.getKey(), entry.getValue())));
            savedRoles.put(entry.getKey(), role);
        }

        createOrUpdateDemoUser("admin", "123", "Nguyễn Quản Trị", "IT & Security", savedRoles.get("ADMIN"),
                "0909-001-001", "079090001111", "Trung Tâm Điều Hành Chuỗi Lạnh");
        createOrUpdateDemoUser("farm_dalat", "123", "Vũ Đình Trọng", "Farm & Processing", savedRoles.get("PRODUCER"),
                "0912-345-678", "068090002222", "Dalat Hasfarm (450 Nguyên Tử Lực, Đà Lạt)");
        createOrUpdateDemoUser("farm_mekong", "123", "Lý Hoàng Khang", "Farm & Processing", savedRoles.get("PRODUCER"),
                "0913-456-789", "092091003333", "HTX Xoài Cát Hòa Lộc (Cái Bè, Tiền Giang)");
        createOrUpdateDemoUser("farm_seafood", "123", "Bùi Thanh Hải", "Seafood Processing", savedRoles.get("PRODUCER"),
                "0914-567-890", "056092004444", "Nhà máy Thủy sản KCN Hiệp Phước (Nhà Bè, TP.HCM)");
        createOrUpdateDemoUser("farm_biofresh", "123", "Nguyễn Thị Lan", "Farm & Processing", savedRoles.get("PRODUCER"),
                "0914-101-101", "068091001101", "Cầu Đất Farm (Xuân Trường, Đà Lạt)");
        createOrUpdateDemoUser("farm_ninhphuoc", "123", "Trần Quốc Bảo", "Farm & Processing", savedRoles.get("PRODUCER"),
                "0914-102-102", "058091001102", "Vườn Nho Ba Mọi (Ninh Phước, Ninh Thuận)");
        createOrUpdateDemoUser("farm_daklak", "123", "Y Blưk Niê", "Farm & Processing", savedRoles.get("PRODUCER"),
                "0914-103-103", "066091001103", "HTX Nông nghiệp & Dịch vụ Thành Đạt (Cư M'gar, Đắk Lắk)");
        createOrUpdateDemoUser("farm_organik", "123", "Phạm Minh Tâm", "Farm & Processing", savedRoles.get("PRODUCER"),
                "0914-104-104", "068092001104", "Trang trại Hữu cơ Organica (Thạnh Mỹ, Đơn Dương)");
        createOrUpdateDemoUser("farm_vanphong", "123", "Lê Tấn Lộc", "Seafood Processing", savedRoles.get("PRODUCER"),
                "0914-105-105", "056093001105", "Vùng Nuôi Hải sản Vịnh Vân Phong (Vạn Giã, Khánh Hòa)");
        createOrUpdateDemoUser("farm_tsn_cargo", "123", "Đỗ Hải Đăng", "Seafood Processing", savedRoles.get("PRODUCER"),
                "0914-106-106", "079091001106", "Nhà ga Hàng hóa SCSC Tân Sơn Nhất (Tân Bình, TP.HCM)");
        createOrUpdateDemoUser("farm_meatdeli", "123", "Nguyễn Văn Hùng", "Livestock & Meat", savedRoles.get("PRODUCER"),
                "0914-107-107", "080091001107", "MEATDeli Sài Gòn (KCN Tân Đức, Đức Hòa, Long An)");
        createOrUpdateDemoUser("farm_baf", "123", "Huỳnh Tấn Phát", "Livestock & Meat", savedRoles.get("PRODUCER"),
                "0914-108-108", "072091001108", "Trang trại Chăn nuôi BaF (Tân Châu, Tây Ninh)");
        createOrUpdateDemoUser("farm_cpv", "123", "Trịnh Công Danh", "Livestock & Meat", savedRoles.get("PRODUCER"),
                "0914-109-109", "070091001109", "CPV Food Bình Phước (KCN Becamex, Chơn Thành)");
        createOrUpdateDemoUser("farm_dairy_dalat", "123", "Ngô Thị Thanh Trúc", "Dairy Processing", savedRoles.get("PRODUCER"),
                "0914-110-110", "068093001110", "Dalatmilk Farm (Tu Tra, Đơn Dương)");
        createOrUpdateDemoUser("farm_baoloc", "123", "Võ Hoàng Yến", "Dairy Processing", savedRoles.get("PRODUCER"),
                "0914-111-111", "068094001111", "Nhà máy Chế biến Bơ Sữa Bảo Lộc (P. B'Lao, Bảo Lộc)");
        createOrUpdateDemoUser("farm_longthanh", "123", "Đào Minh Quân", "Dairy Processing", savedRoles.get("PRODUCER"),
                "0914-112-112", "075091001112", "Nhà máy Sữa Lothamilk (Tam Phước, Đồng Nai)");
        createOrUpdateDemoUser("farm_cautre", "123", "Lâm Quốc Cường", "Frozen Processing", savedRoles.get("PRODUCER"),
                "0914-113-113", "079092001113", "CJ Cầu Tre (125/208 Lương Thế Vinh, Tân Phú, TP.HCM)");
        createOrUpdateDemoUser("farm_catlai_cold", "123", "Châu Minh Triết", "Frozen Processing", savedRoles.get("PRODUCER"),
                "0914-114-114", "079093001114", "Tân Cảng Cát Lái (1295B Nguyễn Thị Định, Thủ Đức)");
        createOrUpdateDemoUser("farm_central_kitchen", "123", "Nguyễn Thị Thu Hà", "Central Kitchen", savedRoles.get("PRODUCER"),
                "0914-115-115", "074091001115", "Trung tâm Chế biến Thực phẩm Lái Thiêu (Thuận An, Bình Dương)");

        createOrUpdateDemoUser("driver_01", "123", "Lê Hoàng Nam", "Cold-Chain Logistics",
                savedRoles.get("LOGISTICS_DRIVER"), "0918-234-567", "049092001234", "49C-567.89");
        createOrUpdateDemoUser("driver_02", "123", "Phạm Tài Xế", "Cold-Chain Logistics",
                savedRoles.get("LOGISTICS_DRIVER"), "0908-111-222", "079092008888", "51D-998.12");
        createOrUpdateDemoUser("driver_03", "123", "Trần Văn Lái", "Cold-Chain Logistics",
                savedRoles.get("LOGISTICS_DRIVER"), "0907-333-444", "062091005566", "62C-334.55");
        createOrUpdateDemoUser("driver_04", "123", "Võ Thành Đạt", "Cold-Chain Logistics",
                savedRoles.get("LOGISTICS_DRIVER"), "0906-555-666", "079093007788", "51C-777.99");
        createOrUpdateDemoUser("driver_05", "123", "Đặng Quốc Huy", "Cold-Chain Logistics",
                savedRoles.get("LOGISTICS_DRIVER"), "0905-777-888", "049094009900", "49C-112.33");
        createOrUpdateDemoUser("driver_06", "123", "Hoàng Gia Bảo", "Cold-Chain Logistics",
                savedRoles.get("LOGISTICS_DRIVER"), "0904-999-000", "074095001122", "61C-889.01");

        createOrUpdateDemoUser("qc_gate", "123", "Trần Minh Khoa", "Quality Assurance", savedRoles.get("QC_INSPECTOR"),
                "0903-888-999", "079091005678", "Trạm Kiểm Định KCS Cổng Tiếp Nhận 1");
        createOrUpdateDemoUser("qc_tuduc", "123", "Phan Thanh Thảo", "Quality Assurance",
                savedRoles.get("QC_INSPECTOR"), "0902-666-777", "079096002233", "Trạm Kiểm Định KCS Cổng Tiếp Nhận 2");
        createOrUpdateDemoUser("shelf_staff", "123", "Đỗ Quốc Bảo", "Store Operations",
                savedRoles.get("SHELF_OPERATOR"), "0945-667-788", "079094004455", "Quầy Kệ Mát FEFO A1 & B2 Quận 7");
        createOrUpdateDemoUser("pos_01", "123", "Nguyễn Mai Anh", "POS Checkout", savedRoles.get("CASHIER"),
                "0934-567-890", "079095009876", "Quầy Thu Ngân POS-01 Quận 7");
        createOrUpdateDemoUser("customer", "123", "Lê Minh Tuấn", "Public Consumer", savedRoles.get("CONSUMER"),
                "0988-123-456", "079098007788", "Khách Hàng Thành Viên Bạch Kim");

        for (User u : userRepository.findAll()) {
            if (u.getRole() != null) {
                String rName = u.getRole().getRoleName();
                Role mapped = null;
                if ("ROLE_ADMIN".equals(rName)) mapped = savedRoles.get("ADMIN");
                else if ("ROLE_SUPPLIER".equals(rName)) mapped = savedRoles.get("PRODUCER");
                else if ("ROLE_POS".equals(rName)) mapped = savedRoles.get("CASHIER");
                else if ("ROLE_DRIVER".equals(rName)) mapped = savedRoles.get("LOGISTICS_DRIVER");
                else if ("ROLE_QC".equals(rName) || "INBOUND_GATE".equals(rName)) mapped = savedRoles.get("QC_INSPECTOR");
                if (mapped != null) {
                    u.setRole(mapped);
                    userRepository.save(u);
                }
            }
        }
        Set<String> referencedRoles = userRepository.findAll().stream()
                .filter(u -> u.getRole() != null && u.getRole().getRoleName() != null)
                .map(u -> u.getRole().getRoleName())
                .collect(Collectors.toSet());
        for (String legacyRole : List.of("ROLE_ADMIN", "ROLE_SUPPLIER", "ROLE_POS", "ROLE_DRIVER", "ROLE_QC", "INBOUND_GATE")) {
            if (!referencedRoles.contains(legacyRole)) {
                roleRepository.findByRoleName(legacyRole).ifPresent(roleRepository::delete);
            }
        }
    }

    private void createOrUpdateDemoUser(String username, String rawPass, String fullName, String dept, Role role,
            String phone, String identityCard, String assignedEntity) {
        Optional<User> existing = userRepository.findByUsername(username);
        if (existing.isEmpty()) {
            User u = new User(username, passwordEncoder.encode(rawPass), fullName, dept, role);
            u.setAdminVisiblePassword(rawPass);
            u.setPhone(phone);
            u.setIdentityCard(identityCard);
            u.setAssignedEntity(assignedEntity);
            u.setIsActive(true);
            userRepository.save(u);
        } else {

            User u = existing.get();
            boolean changed = false;
            if (resetDemoUsersMode) {
                u.setPasswordHash(passwordEncoder.encode(rawPass));
                u.setAdminVisiblePassword(rawPass);
                u.setFullName(fullName);
                u.setDepartment(dept);
                u.setRole(role);
                u.setPhone(phone);
                u.setIdentityCard(identityCard);
                u.setAssignedEntity(assignedEntity);
                u.setIsActive(true);
                changed = true;
            } else {
                if (u.getFullName() == null || u.getFullName().isBlank()) {
                    u.setFullName(fullName);
                    changed = true;
                }
                if (u.getDepartment() == null || u.getDepartment().isBlank()) {
                    u.setDepartment(dept);
                    changed = true;
                }
                if (u.getRole() == null) {
                    u.setRole(role);
                    changed = true;
                }
                if ((u.getPhone() == null || u.getPhone().isBlank()) && phone != null) {
                    u.setPhone(phone);
                    changed = true;
                }
                if ((u.getIdentityCard() == null || u.getIdentityCard().isBlank()) && identityCard != null) {
                    u.setIdentityCard(identityCard);
                    changed = true;
                }
                if ((u.getAssignedEntity() == null || u.getAssignedEntity().isBlank()) && assignedEntity != null) {
                    u.setAssignedEntity(assignedEntity);
                    changed = true;
                } else if ("farm_dalat".equals(username) && "Nông Trại Công Nghệ Cao LangBiang".equals(u.getAssignedEntity())) {
                    u.setAssignedEntity(assignedEntity);
                    changed = true;
                } else if ("farm_seafood".equals(username) && "Nhà Máy Thủy Sản Biển Đông Cát Lái".equals(u.getAssignedEntity())) {
                    u.setAssignedEntity(assignedEntity);
                    changed = true;
                }
                if (u.getPasswordHash() == null || u.getPasswordHash().isBlank()) {
                    u.setPasswordHash(passwordEncoder.encode(rawPass));
                    u.setAdminVisiblePassword(rawPass);
                    changed = true;
                } else if ((u.getAdminVisiblePassword() == null || u.getAdminVisiblePassword().isBlank())
                        && rawPass != null && passwordEncoder.matches(rawPass, u.getPasswordHash())) {
                    u.setAdminVisiblePassword(rawPass);
                    changed = true;
                }
            }
            if (changed) {
                userRepository.save(u);
            }
        }
    }

    private void initMySqlAndRedisStorageProfiles() {
        List<StorageProfile> defaults = List.of(
                new StorageProfile("CHILLED_MEAT", "Thịt tươi sống mát", 0.0, 4.0, 80.0, 85.0, "NH3", 40.0, 120, 65.5),
                new StorageProfile("FRESH_SEAFOOD", "Thủy hải sản tươi ướp đá", 0.0, 2.0, 90.0, 98.0, "TMA", 25.0, 72,
                        85.2),
                new StorageProfile("VEG_FRUIT", "Rau củ quả & trái cây tươi", 8.0, 12.0, 85.0, 95.0, "C2H4", 30.0, 168,
                        50.0),
                new StorageProfile("DAIRY", "Sữa tươi & bơ sữa thanh trùng", 2.0, 6.0, 60.0, 70.0, "NONE", 0.0, 240,
                        75.0),
                new StorageProfile("DEEP_FROZEN", "Thực phẩm đông lạnh sâu", -30.0, -18.0, 70.0, 85.0, "NONE", 0.0,
                        2160, 40.0),
                new StorageProfile("DELI_HOT", "Thực phẩm nóng chế biến sẵn", 60.0, 85.0, 40.0, 60.0, "NONE", 0.0, 12,
                        30.0));

        for (StorageProfile p : defaults) {
            Optional<StorageProfile> existingOpt = profileRepository.findById(p.getCategoryCode());
            if (existingOpt.isEmpty()) {
                profileRepository.save(p);
            } else {
                StorageProfile ex = existingOpt.get();
                boolean repaired = false;
                if (!Objects.equals(ex.getCategoryName(), p.getCategoryName())) {
                    ex.setCategoryName(p.getCategoryName());
                    repaired = true;
                }
                if (ex.getBaseShelfLifeHours() == null && p.getBaseShelfLifeHours() != null) {
                    ex.setBaseShelfLifeHours(p.getBaseShelfLifeHours());
                    repaired = true;
                }
                if (ex.getShelfLifeDays() == null || ex.getShelfLifeDays() <= 0
                        || (ex.getShelfLifeDays() == 7 && ex.getBaseShelfLifeHours() != null && ex.getBaseShelfLifeHours() != 168)) {
                    ex.setShelfLifeDays(p.getShelfLifeDays());
                    repaired = true;
                }
                if (repaired) {
                    profileRepository.save(ex);
                }
            }
        }

        for (StorageProfile existing : profileRepository.findAll()) {
            redisPolyglotService.cacheStorageProfile(existing);
        }
    }

    private void initPolyglotBatchesBlockchainCassandraAndNeo4j() {

        boolean hasLegacyChaoticData = blockchainLedgerService.findAllBatches().stream().anyMatch(b -> {
            String c = b != null && b.getBatchCode() != null ? b.getBatchCode() : "";
            String destStr = b != null && b.getTransportJourney() != null
                    ? String.valueOf(b.getTransportJourney().getOrDefault("destination_store", ""))
                    : "";
            return c.startsWith("LOT-FISH-") || c.equals("LOT-VEG-2026-015")
                    || c.equals("LOT-VEG-2026-019") || c.equals("LOT-DAIRY-2026-018")
                    || c.equals("LOT-MEAT-2026-017") || c.equals("LOT-SEA-2026-016")
                    || c.contains("-445") || c.contains("-817")
                    || destStr.equalsIgnoreCase("Siêu Thị Co.opmart Quận 7")
                    || b.getStatus() == null || b.getStatus().isBlank();
        });
        if (hasLegacyChaoticData
                || blockchainLedgerService.findBatchByCode("LOT-MEAT-2026-004").isEmpty()
                || blockchainLedgerService.findBatchByCode("LOT-DELI-2026-003").isEmpty()) {
            log.info("[DATA-MIGRATION] Detected legacy or incomplete batch dataset. Cleaning operational Polyglot DBs and seeding canonical 29 real-map demo batches...");
            blockchainLedgerService.purgeAllOperationalData();
            cassandraTelemetryService.clearAllTelemetry();
            neo4jSupplyChainService.purgeAllGraphData();
            redisPolyglotService.purgeAllOperationalState();
            orderItemRepository.deleteAll();
        }

        seedBatchIfMissingOrClean(
                "LOT-VEG-2026-001",
                "Xà lách thủy canh Đà Lạt VietGAP",
                "VEG_FRUIT",
                "Dalat Hasfarm (450 Nguyên Tử Lực, Đà Lạt)",
                "",
                "",
                List.of("Co.opXtra Tân Phong - SC VivoCity (Quận 7)", "Co.opmart Cống Quỳnh (Quận 1)"),
                List.of("Kệ mát rau củ A1 (8°C - 12°C)"),
                45000.0,
                0.5,
                Map.of(
                        "growing_method", "Thủy canh hồi lưu NFT trong nhà kính",
                        "nutrient_solution_ec", "1.6 mS/cm",
                        "pesticide_test", "0.00 ppm (An toàn tuyệt đối)",
                        "harvest_time", "2026-12-10T05:30:00Z"),
                9.5, 89.0, "C2H4", 12.4, "CREATED");

        seedBatchIfMissingOrClean(
                "LOT-VEG-2026-002",
                "Dâu tây New Zealand thủy canh Cầu Đất",
                "VEG_FRUIT",
                "Cầu Đất Farm (Xuân Trường, Đà Lạt)",
                "49C-567.89",
                "Lê Hoàng Nam",
                List.of("Co.opmart Huỳnh Tấn Phát (Quận 7)", "Co.opXtra Tân Phong - SC VivoCity (Quận 7)"),
                List.of("Kệ trái cây cao cấp A2 (8°C - 12°C)"),
                185000.0,
                0.5,
                Map.of("brix_degree", "12.5 °Bx", "pesticide_test", "0.00 ppm"),
                9.2, 88.0, "C2H4", 10.5, "ASSIGNED_PENDING");

        seedBatchIfMissingOrClean(
                "LOT-VEG-2026-003",
                "Bơ sáp 034 Cư M'gar tuyển chọn loại 1",
                "VEG_FRUIT",
                "HTX Nông nghiệp & Dịch vụ Thành Đạt (Cư M'gar, Đắk Lắk)",
                "49C-567.89",
                "Lê Hoàng Nam",
                List.of("Co.opmart Quang Trung (Gò Vấp)"),
                List.of("Kệ trái cây đặc sản Tây Nguyên A4"),
                78000.0,
                1.0,
                Map.of("dry_matter", "26.5%", "pesticide_residue", "0.00 ppm"),
                10.2, 86.0, "C2H4", 11.0, "READY_FOR_PICKUP");

        seedBatchIfMissingOrClean(
                "LOT-VEG-2026-004",
                "Nho xanh không hạt Ba Mọi Ninh Thuận",
                "VEG_FRUIT",
                "Vườn Nho Ba Mọi (Ninh Phước, Ninh Thuận)",
                "62C-334.55",
                "Trần Văn Lái",
                List.of("Co.opmart Xa Lộ Hà Nội (Thủ Đức)"),
                List.of("Kệ trái cây nội địa A3"),
                95000.0,
                1.0,
                Map.of("brix_degree", "16.0 °Bx", "globalgap_cert", "GGN-405988312"),
                9.8, 87.0, "C2H4", 8.2, "ARRIVED_AT_STORE");

        seedBatchIfMissingOrClean(
                "LOT-VEG-2026-005",
                "Xoài Cát Hòa Lộc Cái Bè VietGAP",
                "VEG_FRUIT",
                "HTX Xoài Cát Hòa Lộc (Cái Bè, Tiền Giang)",
                "61C-889.01",
                "Hoàng Gia Bảo",
                List.of("Co.opXtra Tân Phong - SC VivoCity (Quận 7)", "Co.opmart Cống Quỳnh (Quận 1)"),
                List.of("Kệ trái cây miền Tây A5"),
                85000.0,
                1.0,
                Map.of("brix_degree", "17.5 °Bx", "globalgap_cert", "GGN-406112890"),
                9.4, 88.0, "C2H4", 9.0, "QC_ACCEPTED");

        seedBatchIfMissingOrClean(
                "LOT-VEG-2026-006",
                "Cà chua beef hữu cơ Organica Đơn Dương",
                "VEG_FRUIT",
                "Trang trại Hữu cơ Organica (Thạnh Mỹ, Đơn Dương)",
                "49C-112.33",
                "Đặng Quốc Huy",
                List.of("Co.opmart Huỳnh Tấn Phát (Quận 7)"),
                List.of("Kệ rau hữu cơ A1"),
                55000.0,
                0.5,
                Map.of("usda_organic", "USDA-ORG-2026", "brix", "6.8 °Bx"),
                9.6, 88.0, "C2H4", 10.2, "SOLD");

        seedBatchIfMissingOrClean(
                "LOT-VEG-2026-007",
                "Cải bó xôi hữu cơ Đà Lạt (lô thu hồi mẫu)",
                "VEG_FRUIT",
                "Dalat Hasfarm (450 Nguyên Tử Lực, Đà Lạt)",
                "49C-567.89",
                "Lê Hoàng Nam",
                List.of("Co.opmart Cống Quỳnh (Quận 1)"),
                List.of("Kệ mát rau củ B2"),
                48000.0,
                0.5,
                Map.of("growing_method", "Nhà kính hữu cơ", "harvest_batch", "REC-007"),
                19.5, 97.0, "C2H4", 46.0, "RECALLED");

        seedBatchIfMissingOrClean(
                "LOT-VEG-2026-008",
                "Cải kale xoăn thủy canh Đà Lạt",
                "VEG_FRUIT",
                "Dalat Hasfarm (450 Nguyên Tử Lực, Đà Lạt)",
                "62C-334.55",
                "Trần Văn Lái",
                List.of("Co.opmart Cống Quỳnh (Quận 1)"),
                List.of("Kệ mát rau củ cao cấp A6 (8°C - 12°C)"),
                52000.0,
                0.4,
                Map.of("growing_method", "Thủy canh hồi lưu chuẩn GlobalGAP", "pesticide_test", "0.00 ppm"),
                9.5, 89.0, "C2H4", 10.8, "ON_SHELF");

        seedBatchIfMissingOrClean(
                "LOT-MEAT-2026-001",
                "Thịt ba rọi heo thảo mộc Chilled BaF",
                "CHILLED_MEAT",
                "Trang trại Chăn nuôi BaF (Tân Châu, Tây Ninh)",
                "",
                "",
                List.of("Co.opmart Thắng Lợi (Tân Phú)"),
                List.of("Tủ thịt mát M1"),
                135000.0,
                0.5,
                Map.of("ph_level", "5.72", "herbal_feed", "100% Thảo mộc tự nhiên"),
                2.0, 84.0, "NH3", 7.5, "CREATED");

        seedBatchIfMissingOrClean(
                "LOT-MEAT-2026-002",
                "Ức gà phi lê hữu cơ CPV Bình Phước",
                "CHILLED_MEAT",
                "CPV Food Bình Phước (KCN Becamex, Chơn Thành)",
                "51C-777.99",
                "Võ Thành Đạt",
                List.of("Co.opmart Xa Lộ Hà Nội (Thủ Đức)"),
                List.of("Tủ thịt mát gia cầm M3"),
                88000.0,
                0.5,
                Map.of("salmonella_test", "Chờ tái kiểm do sự cố lạnh", "chill_temp", "1.8°C"),
                18.5, 93.0, "NH3", 68.0, "ARRIVED_AT_STORE");

        seedBatchIfMissingOrClean(
                "LOT-MEAT-2026-003",
                "Thịt thăn ngoại bò Wagyu Úc Chilled",
                "CHILLED_MEAT",
                "MEATDeli Sài Gòn (KCN Tân Đức, Đức Hòa, Long An)",
                "62C-334.55",
                "Trần Văn Lái",
                List.of("Co.opXtra Tân Phong - SC VivoCity (Quận 7)", "Co.opmart Quang Trung (Gò Vấp)"),
                List.of("Tủ thịt mát chuyên dụng M2 (0°C - 4°C)"),
                195000.0,
                0.5,
                Map.of(
                        "veterinary_cert", "VN-VET-2026-99281",
                        "slaughter_method", "Làm mát Chilled 24h ở 0°C..4°C",
                        "ph_level", "5.65 (Chuẩn thịt tươi)",
                        "antibiotic_residue", "Không phát hiện"),
                2.1, 84.0, "NH3", 11.0, "ON_SHELF");

        seedBatchIfMissingOrClean(
                "LOT-MEAT-2026-004",
                "Sườn non heo mát MEATDeli (chờ xác nhận thu hồi)",
                "CHILLED_MEAT",
                "MEATDeli Sài Gòn (KCN Tân Đức, Đức Hòa, Long An)",
                "62C-334.55",
                "Trần Văn Lái",
                List.of("Co.opmart Huỳnh Tấn Phát (Quận 7)"),
                List.of("Khu cách ly KCS cổng 1"),
                155000.0,
                0.5,
                Map.of("veterinary_cert", "VN-VET-2026-99304", "ph_level", "6.45"),
                16.2, 92.0, "NH3", 58.0, "RECALL_PENDING_PRODUCER");

        seedBatchIfMissingOrClean(
                "LOT-MEAT-2026-005",
                "Nạc dăm heo mát Chilled MEATDeli",
                "CHILLED_MEAT",
                "MEATDeli Sài Gòn (KCN Tân Đức, Đức Hòa, Long An)",
                "",
                "",
                List.of("Co.opmart Nguyễn Đình Chiểu (Quận 3)"),
                List.of("Tủ thịt mát M4"),
                148000.0,
                0.5,
                Map.of("veterinary_cert", "VN-VET-2026-99412", "ph_level", "5.70"),
                2.2, 83.5, "NH3", 8.0, "CREATED");

        seedBatchIfMissingOrClean(
                "LOT-MEAT-2026-006",
                "Đùi tỏi gà tươi mát CPV Chơn Thành",
                "CHILLED_MEAT",
                "CPV Food Bình Phước (KCN Becamex, Chơn Thành)",
                "51C-777.99",
                "Võ Thành Đạt",
                List.of("Co.opmart Quang Trung (Gò Vấp)"),
                List.of("Tủ thịt gia cầm M5 (0°C - 4°C)"),
                79000.0,
                0.5,
                Map.of("salmonella_test", "Âm tính", "ph_level", "5.82"),
                2.0, 84.0, "NH3", 9.4, "QC_ACCEPTED");

        seedBatchIfMissingOrClean(
                "LOT-SEA-2026-001",
                "Tôm hùm bông vịnh Vân Phong giao nhanh",
                "FRESH_SEAFOOD",
                "Vùng Nuôi Hải sản Vịnh Vân Phong (Vạn Giã, Khánh Hòa)",
                "51D-998.12",
                "Phạm Tài Xế",
                List.of("Co.opmart Cống Quỳnh (Quận 1)", "Co.opmart Nguyễn Đình Chiểu (Quận 3)"),
                List.of("Quầy hải sản sống cao cấp S2 (0°C - 2°C)"),
                890000.0,
                1.2,
                Map.of("oxygen_saturation", "98%", "antibiotic_test", "Âm tính"),
                1.5, 92.0, "TMA", 9.8, "ASSIGNED_PENDING");

        seedBatchIfMissingOrClean(
                "LOT-SEA-2026-002",
                "Cá hồi Na Uy phi lê tươi Sashimi",
                "FRESH_SEAFOOD",
                "Nhà máy Thủy sản KCN Hiệp Phước (Nhà Bè, TP.HCM)",
                "51D-998.12",
                "Phạm Tài Xế",
                List.of("Co.opmart Huỳnh Tấn Phát (Quận 7)", "Co.opmart Cống Quỳnh (Quận 1)"),
                List.of("Quầy hải sản tươi sống S1 (0°C - 2°C)"),
                320000.0,
                0.4,
                Map.of(
                        "catch_origin", "Nhập khẩu đường hàng không (Oslo -> SGN)",
                        "histamine_ppm", "4.2 ppm (Chuẩn < 50 ppm)",
                        "parasite_screening", "Âm tính (Soi chiếu UV)"),
                1.2, 91.0, "TMA", 14.8, "READY_FOR_PICKUP");

        seedBatchIfMissingOrClean(
                "LOT-SEA-2026-003",
                "Cua hoàng đế Alaska tươi sống nhập khẩu",
                "FRESH_SEAFOOD",
                "Nhà ga Hàng hóa SCSC Tân Sơn Nhất (Tân Bình, TP.HCM)",
                "51D-998.12",
                "Phạm Tài Xế",
                List.of("Co.opmart Nguyễn Đình Chiểu (Quận 3)"),
                List.of("Bể hải sản lạnh S1"),
                1650000.0,
                2.5,
                Map.of("water_temp", "1.0°C", "salinity", "32 ppt"),
                1.1, 93.0, "TMA", 8.5, "ON_SHELF");

        seedBatchIfMissingOrClean(
                "LOT-SEA-2026-004",
                "Tôm sú tươi sống ướp đá KCN Hiệp Phước",
                "FRESH_SEAFOOD",
                "Nhà máy Thủy sản KCN Hiệp Phước (Nhà Bè, TP.HCM)",
                "",
                "",
                List.of("Co.opXtra Tân Phong - SC VivoCity (Quận 7)"),
                List.of("Quầy hải sản tươi sống S3"),
                265000.0,
                1.0,
                Map.of("antibiotic_test", "Âm tính", "ice_slurry_temp", "0.8°C"),
                1.2, 92.0, "TMA", 9.0, "CREATED");

        seedBatchIfMissingOrClean(
                "LOT-SEA-2026-005",
                "Sò điệp Nhật Bản tươi tách vỏ SCSC",
                "FRESH_SEAFOOD",
                "Nhà ga Hàng hóa SCSC Tân Sơn Nhất (Tân Bình, TP.HCM)",
                "51C-777.99",
                "Võ Thành Đạt",
                List.of("Co.opmart Cống Quỳnh (Quận 1)"),
                List.of("Quầy hải sản nhập khẩu S4"),
                410000.0,
                0.5,
                Map.of("origin_port", "Hokkaido -> SGN Cargo", "histamine_ppm", "3.1 ppm"),
                1.0, 92.5, "TMA", 8.2, "ARRIVED_AT_STORE");

        seedBatchIfMissingOrClean(
                "LOT-DAIRY-2026-001",
                "Phô mai Mozzarella tươi Bảo Lộc",
                "DAIRY",
                "Nhà máy Chế biến Bơ Sữa Bảo Lộc (P. B'Lao, Bảo Lộc)",
                "",
                "",
                List.of("Co.opXtra Tân Phong - SC VivoCity (Quận 7)"),
                List.of("Tủ bơ sữa D2"),
                115000.0,
                0.25,
                Map.of("milk_origin", "100% Sữa bò tươi Bảo Lộc", "lactic_acid", "0.14%"),
                4.0, 64.0, "NONE", 0.0, "CREATED");

        seedBatchIfMissingOrClean(
                "LOT-DAIRY-2026-002",
                "Sữa tươi thanh trùng Lothamilk Tam Phước",
                "DAIRY",
                "Nhà máy Sữa Lothamilk (Tam Phước, Đồng Nai)",
                "49C-112.33",
                "Đặng Quốc Huy",
                List.of("Co.opmart Nguyễn Đình Chiểu (Quận 3)"),
                List.of("Tủ lạnh sữa tươi D3"),
                48000.0,
                0.9,
                Map.of("probiotic_cfu", "> 10^9 CFU/g", "protein", "3.4g/100ml"),
                3.5, 66.0, "NONE", 0.0, "QC_ACCEPTED");

        seedBatchIfMissingOrClean(
                "LOT-DAIRY-2026-003",
                "Sữa tươi thanh trùng Dalatmilk 100% nguyên chất",
                "DAIRY",
                "Dalatmilk Farm (Tu Tra, Đơn Dương)",
                "49C-112.33",
                "Đặng Quốc Huy",
                List.of("Co.opmart Huỳnh Tấn Phát (Quận 7)", "Co.opmart Cống Quỳnh (Quận 1)"),
                List.of("Tủ mát sữa thanh trùng D1 (2°C - 6°C)"),
                42000.0,
                1.0,
                Map.of(
                        "pasteurization_temp", "72°C trong 15 giây (HTST)",
                        "somatic_cell_count", "< 150,000 cells/ml (Chuẩn A)",
                        "melamine_test", "Âm tính"),
                3.8, 65.0, "NONE", 0.0, "ON_SHELF");

        seedBatchIfMissingOrClean(
                "LOT-DAIRY-2026-004",
                "Sữa chua uống men sống Lothamilk",
                "DAIRY",
                "Nhà máy Sữa Lothamilk (Tam Phước, Đồng Nai)",
                "62C-334.55",
                "Trần Văn Lái",
                List.of("Co.opmart Xa Lộ Hà Nội (Thủ Đức)"),
                List.of("Tủ mát bơ sữa D4"),
                39000.0,
                0.5,
                Map.of("probiotic_strain", "Lactobacillus casei", "lactic_acid", "0.15%"),
                3.6, 64.0, "NONE", 0.0, "ASSIGNED_PENDING");

        seedBatchIfMissingOrClean(
                "LOT-FROZEN-2026-001",
                "Phi lê cá tuyết Đại Tây Dương cấp đông sâu",
                "DEEP_FROZEN",
                "Tân Cảng Cát Lái (1295B Nguyễn Thị Định, Thủ Đức)",
                "",
                "",
                List.of("Co.opXtra Tân Phong - SC VivoCity (Quận 7)"),
                List.of("Tủ đông hải sản nhập khẩu F2"),
                420000.0,
                0.5,
                Map.of("core_temp", "-22.0°C", "glazing_ratio", "< 5%"),
                -21.0, 74.0, "NONE", 0.0, "CREATED");

        seedBatchIfMissingOrClean(
                "LOT-FROZEN-2026-002",
                "Há cảo tôm thượng hạng CJ Cầu Tre IQF",
                "DEEP_FROZEN",
                "CJ Cầu Tre (125/208 Lương Thế Vinh, Tân Phú, TP.HCM)",
                "51C-777.99",
                "Võ Thành Đạt",
                List.of("Co.opmart Quang Trung (Gò Vấp)", "Co.opmart Thắng Lợi (Tân Phú)"),
                List.of("Tủ đông âm sâu F1 (-25°C đến -18°C)"),
                89000.0,
                0.5,
                Map.of(
                        "freezing_technology", "Cấp đông siêu tốc IQF ở -35°C",
                        "core_temperature", "-21.5°C",
                        "packaging_integrity", "Hút chân không 2 lớp PA/PE"),
                -20.5, 78.0, "NONE", 0.0, "ON_SHELF");

        seedBatchIfMissingOrClean(
                "LOT-FROZEN-2026-003",
                "Chả giò hải sản đặc biệt CJ Cầu Tre",
                "DEEP_FROZEN",
                "CJ Cầu Tre (125/208 Lương Thế Vinh, Tân Phú, TP.HCM)",
                "51C-777.99",
                "Võ Thành Đạt",
                List.of("Co.opmart Thắng Lợi (Tân Phú)"),
                List.of("Tủ đông âm sâu F3"),
                96000.0,
                0.5,
                Map.of("core_temp", "-21.0°C", "freezing_method", "IQF"),
                -20.0, 75.0, "NONE", 0.0, "READY_FOR_PICKUP");

        seedBatchIfMissingOrClean(
                "LOT-DELI-2026-001",
                "Vịt quay Bắc Kinh da giòn quầy Deli nóng",
                "DELI_HOT",
                "Trung tâm Chế biến Thực phẩm Lái Thiêu (Thuận An, Bình Dương)",
                "",
                "",
                List.of("Co.opmart Cống Quỳnh (Quận 1)"),
                List.of("Tủ giữ nóng Deli H2"),
                245000.0,
                1.5,
                Map.of("roasting_temp", "90°C", "holding_temp", ">= 65°C"),
                67.0, 55.0, "NONE", 0.0, "CREATED");

        seedBatchIfMissingOrClean(
                "LOT-DELI-2026-002",
                "Gà quay thảo mộc nguyên con quầy Deli nóng",
                "DELI_HOT",
                "Trung tâm Chế biến Thực phẩm Lái Thiêu (Thuận An, Bình Dương)",
                "61C-889.01",
                "Hoàng Gia Bảo",
                List.of("Co.opmart Huỳnh Tấn Phát (Quận 7)", "Co.opmart Cống Quỳnh (Quận 1)"),
                List.of("Tủ giữ nóng hồng ngoại Deli H1 (60°C - 75°C)"),
                149000.0,
                1.2,
                Map.of(
                        "roasting_core_temp", "85°C trong 45 phút",
                        "holding_temperature", ">= 63°C liên tục",
                        "microbiological_test", "Salmonella / E.coli: Âm tính"),
                66.5, 52.0, "NONE", 0.0, "ON_SHELF");

        seedBatchIfMissingOrClean(
                "LOT-DELI-2026-003",
                "Chân giò muối thảo mộc nóng quầy Deli",
                "DELI_HOT",
                "Trung tâm Chế biến Thực phẩm Lái Thiêu (Thuận An, Bình Dương)",
                "61C-889.01",
                "Hoàng Gia Bảo",
                List.of("Co.opmart Quang Trung (Gò Vấp)"),
                List.of("Tủ giữ nóng Deli H3"),
                179000.0,
                1.0,
                Map.of("holding_temperature", ">= 65°C", "microbiological_test", "Âm tính"),
                68.0, 51.0, "NONE", 0.0, "SOLD");

        repairPersistedBatchesMetadataIfIncomplete();
    }

    private void repairPersistedBatchesMetadataIfIncomplete() {
        List<User> producerUsers = userRepository.findAll().stream()
                .filter(u -> u.getRole() != null && "PRODUCER".equalsIgnoreCase(u.getRole().getRoleName()))
                .toList();
        Map<String, User> producersByUsername = new LinkedHashMap<>();
        for (User u : producerUsers) {
            if (u.getUsername() != null) {
                producersByUsername.put(u.getUsername().trim().toLowerCase(), u);
            }
        }

        for (FoodBatchDocument b : blockchainLedgerService.findAllBatches()) {
            if (b == null || b.getBatchCode() == null) {
                continue;
            }
            boolean dirty = false;
            boolean farmOrOriginChanged = false;
            String code = b.getBatchCode();

            if (b.getStatus() == null || b.getStatus().isBlank()) {
                String tjStatus = b.getTransportJourney() != null
                        ? String.valueOf(b.getTransportJourney().getOrDefault("status", "")).trim().toUpperCase()
                        : "";
                String repairedStatus;
                if ("DELIVERED".equals(tjStatus) || "ARRIVED".equals(tjStatus) || "ARRIVED_AT_STORE".equals(tjStatus)) {
                    repairedStatus = "ARRIVED_AT_STORE";
                } else if ("IN_TRANSIT".equals(tjStatus)) {
                    repairedStatus = "IN_TRANSIT";
                } else {
                    String vp = b.getTransportJourney() != null
                            ? String.valueOf(b.getTransportJourney().getOrDefault("vehicle_plate", "")).trim()
                            : "";
                    repairedStatus = !vp.isEmpty() ? "READY_FOR_PICKUP" : "CREATED";
                }
                b.setStatus(repairedStatus);
                dirty = true;
            }

            if ((b.getUnitPrice() == null || b.getUnitPrice() <= 0) && "LOT-VEG-2026-001".equals(code)) {
                b.setUnitPrice(45000.0);
                dirty = true;
            }

            String curCreatedBy = b.getCreatedBy() != null ? b.getCreatedBy().trim().toLowerCase() : "";
            User ownerProducer = !curCreatedBy.isEmpty() ? producersByUsername.get(curCreatedBy) : null;
            if (ownerProducer == null) {
                String resolvedCreator = resolveDefaultCreatedBy(b.getFarmName(), b.getCategory());
                ownerProducer = producersByUsername.get(resolvedCreator.toLowerCase());
                if (ownerProducer != null && !ownerProducer.getUsername().equalsIgnoreCase(curCreatedBy)) {
                    b.setCreatedBy(ownerProducer.getUsername());
                    dirty = true;
                } else if (curCreatedBy.isEmpty() && !resolvedCreator.isEmpty()) {
                    b.setCreatedBy(resolvedCreator);
                    dirty = true;
                }
            }
            if (ownerProducer != null && ownerProducer.getAssignedEntity() != null && !ownerProducer.getAssignedEntity().isBlank()) {
                String canonicalFarm = ownerProducer.getAssignedEntity().trim();
                String currentFarm = b.getFarmName() != null ? b.getFarmName().trim() : "";
                if (!canonicalFarm.equals(currentFarm)) {
                    b.setFarmName(canonicalFarm);
                    dirty = true;
                    farmOrOriginChanged = true;
                }
            }

            if (b.getTransportJourney() != null) {
                String destStoreRaw = String.valueOf(b.getTransportJourney().getOrDefault("destination_store", "")).trim();
                boolean invalidDestStore = destStoreRaw.isEmpty() || "null".equalsIgnoreCase(destStoreRaw)
                        || "Kho Tiếp Nhận Siêu Thị".equalsIgnoreCase(destStoreRaw)
                        || "Siêu Thị Co.opmart Quận 7".equalsIgnoreCase(destStoreRaw);
                String destStore = invalidDestStore ? "Co.opmart Huỳnh Tấn Phát (Quận 7)" : destStoreRaw;
                double[] fCoords = resolveFarmCoordinates(b.getFarmName(), b.getCategory());
                double[] sCoords = resolveStoreCoordinates(destStore);
                int canonicalDistKm = resolveRegionalDistanceKm(b.getFarmName(), fCoords, sCoords);
                Object originCoords = b.getTransportJourney().get("origin_coords");
                Object destCoords = b.getTransportJourney().get("dest_coords");
                boolean coordsOutdated = originCoords == null || destCoords == null;
                if (!coordsOutdated && originCoords instanceof List<?> ocList && ocList.size() >= 2
                        && destCoords instanceof List<?> dcList && dcList.size() >= 2
                        && ocList.get(0) instanceof Number oLat && ocList.get(1) instanceof Number oLng
                        && dcList.get(0) instanceof Number dLat && dcList.get(1) instanceof Number dLng) {
                    if (Math.abs(oLat.doubleValue() - fCoords[0]) > 0.001
                            || Math.abs(oLng.doubleValue() - fCoords[1]) > 0.001
                            || Math.abs(dLat.doubleValue() - sCoords[0]) > 0.001
                            || Math.abs(dLng.doubleValue() - sCoords[1]) > 0.001) {
                        coordsOutdated = true;
                    }
                }
                int curDistKm = b.getTransportJourney().get("distance_km") instanceof Number dn ? dn.intValue() : 0;
                if (coordsOutdated || invalidDestStore || farmOrOriginChanged || curDistKm != canonicalDistKm) {
                    b.getTransportJourney().put("destination_store", destStore);
                    b.getTransportJourney().put("origin_coords", List.of(fCoords[0], fCoords[1]));
                    b.getTransportJourney().put("dest_coords", List.of(sCoords[0], sCoords[1]));
                    b.getTransportJourney().put("distance_km", canonicalDistKm);
                    String curStatus = b.getStatus() != null ? b.getStatus().toUpperCase() : "";
                    if ("CREATED".equals(curStatus) || "ASSIGNED_PENDING".equals(curStatus) || "READY_FOR_PICKUP".equals(curStatus)) {
                        b.getTransportJourney().put("route", "Đang lưu kho ban đầu tại " + (b.getFarmName() != null ? b.getFarmName() : "Nông trại"));
                    } else {
                        b.getTransportJourney().put("route", (b.getFarmName() != null ? b.getFarmName() : "Cơ sở sản xuất") + " -> " + destStore + " (" + canonicalDistKm + " km)");
                    }
                    dirty = true;
                }
                String curDev = String.valueOf(b.getTransportJourney().getOrDefault("iot_device_id", ""));
                if ("SENSOR-STORAGE-FARM".equalsIgnoreCase(curDev)) {
                    String vp = String.valueOf(b.getTransportJourney().getOrDefault("vehicle_plate", ""));
                    String mappedDev = !vp.isBlank() ? MqttIngestionService.deriveDeviceId(null, vp, code) : "";
                    b.getTransportJourney().put("iot_device_id", mappedDev);
                    dirty = true;
                }
                String drvUser = String.valueOf(b.getTransportJourney().getOrDefault("driver_username", "")).trim();
                String drvName = String.valueOf(b.getTransportJourney().getOrDefault("driver_name", "")).trim();
                String vp = String.valueOf(b.getTransportJourney().getOrDefault("vehicle_plate", "")).trim();
                if ((drvUser.isEmpty() || "null".equalsIgnoreCase(drvUser)) && (!drvName.isEmpty() || !vp.isEmpty())) {
                    String resolvedDrvUser = resolveDriverUsername(drvName, vp);
                    if (!resolvedDrvUser.isEmpty()) {
                        b.getTransportJourney().put("driver_username", resolvedDrvUser);
                        dirty = true;
                    }
                }
                String stUpper = b.getStatus() != null ? b.getStatus().trim().toUpperCase() : "";
                boolean pastDeparture = "IN_TRANSIT".equals(stUpper) || "ARRIVED_AT_STORE".equals(stUpper)
                        || "QC_ACCEPTED".equals(stUpper) || "ON_SHELF".equals(stUpper) || "SOLD".equals(stUpper);
                if (pastDeparture) {
                    if (b.getTransportJourney().get("departed_at") == null) {
                        b.getTransportJourney().put("departed_at", Instant.now().minus(6, ChronoUnit.HOURS).toString());
                        dirty = true;
                    }
                    if (!"IN_TRANSIT".equals(stUpper) && b.getTransportJourney().get("arrived_at") == null) {
                        b.getTransportJourney().put("arrived_at", Instant.now().minus(3, ChronoUnit.HOURS).toString());
                        dirty = true;
                    }
                }
            }

            if (b.getQcInspection() != null && !b.getQcInspection().isEmpty()) {
                Object inspectedAt = b.getQcInspection().get("inspectedAt");
                Object signedAt = b.getQcInspection().get("signedAt");
                if (signedAt == null && inspectedAt != null) {
                    b.getQcInspection().put("signedAt", inspectedAt);
                    dirty = true;
                } else if (inspectedAt == null && signedAt != null) {
                    b.getQcInspection().put("inspectedAt", signedAt);
                    dirty = true;
                }
            }

            if (dirty) {
                log.info("[DATA-REPAIR] Repaired missing persisted metadata for batch {} (status={}, createdBy={}, farmName={})",
                        code, b.getStatus(), b.getCreatedBy(), b.getFarmName());
                blockchainLedgerService.saveFoodBatch(b);
                if (farmOrOriginChanged) {
                    String vpSync = b.getTransportJourney() != null
                            ? String.valueOf(b.getTransportJourney().getOrDefault("vehicle_plate", ""))
                            : "";
                    List<String> serialsSync = b.getItemQrSerials() != null
                            ? b.getItemQrSerials().stream().map(FoodBatchDocument.ItemQrSerial::getSerialCode).collect(Collectors.toList())
                            : Collections.emptyList();
                    neo4jSupplyChainService.upsertBatchToGraph(
                            code, b.getProductName(), b.getCategory(), b.getFarmName(), vpSync,
                            null, null, serialsSync);
                }
            }
        }
    }

    private String resolveDefaultCreatedBy(String farmName, String category) {
        String fn = farmName != null ? farmName.trim().toLowerCase() : "";
        if (!fn.isEmpty()) {
            for (User u : userRepository.findAll()) {
                if (u.getRole() != null && "PRODUCER".equalsIgnoreCase(u.getRole().getRoleName())
                        && u.getAssignedEntity() != null && !u.getAssignedEntity().isBlank()) {
                    String ae = u.getAssignedEntity().trim().toLowerCase();
                    if (ae.equals(fn)) {
                        return u.getUsername();
                    }
                }
            }
        }
        if (fn.contains("cầu đất") || fn.contains("bio-fresh") || fn.contains("tuyền lâm")) return "farm_biofresh";
        if (fn.contains("dalat hasfarm") || fn.contains("langbiang")) return "farm_dalat";
        if (fn.contains("ba mọi") || fn.contains("ninh phước") || fn.contains("ninh thuận")) return "farm_ninhphuoc";
        if (fn.contains("thành đạt") || fn.contains("cư m'gar") || fn.contains("đắk lắk")) return "farm_daklak";
        if (fn.contains("organica") || fn.contains("organik")) return "farm_organik";
        if (fn.contains("vân phong") || fn.contains("nha trang")) return "farm_vanphong";
        if (fn.contains("scsc") || fn.contains("tân sơn nhất")) return "farm_tsn_cargo";
        if (fn.contains("hiệp phước") || fn.contains("biển đông")) return "farm_seafood";
        if (fn.contains("tân cảng") || fn.contains("ngoại quan") || fn.contains("cát lái")) return "farm_catlai_cold";
        if (fn.contains("cầu tre")) return "farm_cautre";
        if (fn.contains("meatdeli")) return "farm_meatdeli";
        if (fn.contains("baf")) return "farm_baf";
        if (fn.contains("cpv") || fn.contains("bình phước")) return "farm_cpv";
        if (fn.contains("dalatmilk") || fn.contains("tu tra") || fn.contains("bò sữa") || (fn.contains("đơn dương") && !fn.contains("organica"))) return "farm_dairy_dalat";
        if (fn.contains("bảo lộc")) return "farm_baoloc";
        if (fn.contains("lothamilk") || fn.contains("long thành")) return "farm_longthanh";
        if (fn.contains("lái thiêu") || fn.contains("central kitchen") || fn.contains("bình dương")) return "farm_central_kitchen";
        if (fn.contains("cái bè") || fn.contains("hòa lộc") || fn.contains("tiền giang") || fn.contains("mekong")) return "farm_mekong";
        if (fn.contains("đà lạt")) return "farm_dalat";
        if ("FRESH_SEAFOOD".equalsIgnoreCase(category)) return "farm_seafood";
        if ("CHILLED_MEAT".equalsIgnoreCase(category)) return "farm_meatdeli";
        if ("DAIRY".equalsIgnoreCase(category)) return "farm_dairy_dalat";
        if ("DEEP_FROZEN".equalsIgnoreCase(category)) return "farm_cautre";
        if ("DELI_HOT".equalsIgnoreCase(category)) return "farm_central_kitchen";
        return "farm_dalat";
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

    private double[] resolveFarmCoordinates(String farmName, String category) {
        if (farmName == null)
            return new double[] { 11.96437, 108.45276 };
        String fn = farmName.toLowerCase();
        if (fn.contains("cầu đất") || fn.contains("tuyền lâm") || fn.contains("bio-fresh")) {
            return new double[] { 11.88225, 108.55748 };
        } else if (fn.contains("dalatmilk") || fn.contains("tu tra") || (fn.contains("bò sữa") && fn.contains("đơn dương"))) {
            return new double[] { 11.74509, 108.42655 };
        } else if (fn.contains("organica") || fn.contains("đơn dương") || fn.contains("don duong") || fn.contains("organik")) {
            return new double[] { 11.76009, 108.49022 };
        } else if (fn.contains("bảo lộc") || fn.contains("bao loc")) {
            return new double[] { 11.54608, 107.80950 };
        } else if (fn.contains("dalat hasfarm") || fn.contains("nguyên tử lực") || fn.contains("đà lạt") || fn.contains("langbiang") || fn.contains("lâm đồng")) {
            return new double[] { 11.96437, 108.45276 };
        } else if (fn.contains("nha trang") || fn.contains("vân phong") || fn.contains("vạn giã") || fn.contains("khánh hòa")) {
            return new double[] { 12.69280, 109.22360 };
        } else if (fn.contains("thành đạt") || fn.contains("đắk lắk") || fn.contains("cư m'gar")) {
            return new double[] { 12.89592, 108.06965 };
        } else if (fn.contains("ba mọi") || fn.contains("ninh thuận") || fn.contains("ninh phước")) {
            return new double[] { 11.56446, 108.98135 };
        } else if (fn.contains("bình phước") || fn.contains("cpv") || fn.contains("chơn thành") || fn.contains("becamex")) {
            return new double[] { 11.44957, 106.64807 };
        } else if (fn.contains("tây ninh") || fn.contains("baf") || fn.contains("tân châu")) {
            return new double[] { 11.55173, 106.17392 };
        } else if (fn.contains("long an") || fn.contains("đức hòa") || fn.contains("tân đức") || fn.contains("bến lức") || fn.contains("meatdeli")) {
            return new double[] { 10.88407, 106.39812 };
        } else if (fn.contains("lái thiêu") || fn.contains("bình dương") || fn.contains("thuận an") || fn.contains("central kitchen")) {
            return new double[] { 10.88043, 106.69864 };
        } else if (fn.contains("lothamilk") || fn.contains("tam phước") || fn.contains("đồng nai") || fn.contains("long thành")) {
            return new double[] { 10.86070, 106.92749 };
        } else if (fn.contains("tân phú") || fn.contains("cầu tre") || fn.contains("lương thế vinh")) {
            return new double[] { 10.76226, 106.62889 };
        } else if (fn.contains("scsc") || fn.contains("tân sơn nhất") || fn.contains("tân bình")) {
            return new double[] { 10.81581, 106.66780 };
        } else if (fn.contains("cái bè") || fn.contains("hòa lộc") || fn.contains("tiền giang") || fn.contains("mekong") || fn.contains("cần thơ")) {
            return new double[] { 10.33916, 106.03906 };
        } else if (fn.contains("hiệp phước") || fn.contains("nhà bè")) {
            return new double[] { 10.64817, 106.74044 };
        } else if (fn.contains("cát lái") || fn.contains("tân cảng") || fn.contains("biển đông")) {
            return new double[] { 10.77431, 106.77094 };
        }
        return new double[] { 11.96437, 108.45276 };
    }

    private void seedBatchIfMissingOrClean(
            String batchCode,
            String productName,
            String category,
            String farmName,
            String vehiclePlate,
            String driverName,
            List<String> supermarkets,
            List<String> shelves,
            double price,
            double weightKg,
            Map<String, Object> dynamicAttrs,
            double avgTemp,
            double avgHum,
            String gasType,
            double avgGas,
            String finalStatus) {
        Optional<FoodBatchDocument> existingOpt = blockchainLedgerService.findBatchByCode(batchCode);
        List<BlockchainBlock> existingChain = blockchainLedgerService.getChainByBatch(batchCode);

        if (existingOpt.isPresent()) {
            return;
        }

        seedBatchWithFullWorkflow(
                batchCode, productName, category, farmName, vehiclePlate, driverName,
                supermarkets, shelves, price, weightKg, dynamicAttrs, avgTemp, avgHum, gasType, avgGas, finalStatus);
    }

    private void seedBatchWithFullWorkflow(
            String batchCode,
            String productName,
            String category,
            String farmName,
            String vehiclePlate,
            String driverName,
            List<String> supermarkets,
            List<String> shelves,
            double price,
            double weightKg,
            Map<String, Object> dynamicAttrs,
            double avgTemp,
            double avgHum,
            String gasType,
            double avgGas,
            String finalStatus) {

        Optional<FoodBatchDocument> existing = blockchainLedgerService.findBatchByCode(batchCode);
        if (existing.isPresent()) {
            log.info(
                    "[DATA-INIT] Lô hàng {} đã tồn tại trong CSDL (Trạng thái: {}). Giữ nguyên trạng thái và dữ liệu thực tế, không ghi đè lại!",
                    batchCode, existing.get().getStatus());
            return;
        }

        blockchainLedgerService.clearChainForBatch(batchCode);
        cassandraTelemetryService.clearTelemetryForBatch(batchCode);

        boolean hasCompletedTransport = "ARRIVED_AT_STORE".equals(finalStatus)
                || "DELIVERED".equals(finalStatus)
                || "QC_ACCEPTED".equals(finalStatus)
                || "ON_SHELF".equals(finalStatus)
                || "SOLD".equals(finalStatus)
                || "RECALL_PENDING_PRODUCER".equals(finalStatus)
                || "RECALLED".equals(finalStatus);
        boolean hasPassedQc = "QC_ACCEPTED".equals(finalStatus)
                || "ON_SHELF".equals(finalStatus)
                || "SOLD".equals(finalStatus);
        boolean isRejectedQc = "RECALL_PENDING_PRODUCER".equals(finalStatus)
                || "RECALLED".equals(finalStatus);
        boolean isStockedOnShelf = "ON_SHELF".equals(finalStatus)
                || "SOLD".equals(finalStatus);
        boolean isSoldOut = "SOLD".equals(finalStatus);
        boolean isRecalled = "RECALLED".equals(finalStatus);
        boolean isHeavyBreachDemo = "LOT-MEAT-2026-002".equals(batchCode) || isRejectedQc;

        FoodBatchDocument batch = new FoodBatchDocument();
        batch.setBatchCode(batchCode);
        batch.setBatchQrCode("QR-BATCH-" + batchCode);
        batch.setProductName(productName);
        batch.setCategory(category);
        batch.setFarmName(farmName);
        batch.setCreatedBy(resolveDefaultCreatedBy(farmName, category));
        batch.setHarvestDate(Instant.now().minus(18, ChronoUnit.HOURS));
        batch.setStatus(finalStatus);
        batch.setUnitPrice(price);
        applyPackagingProfile(batch, batchCode, category, price, weightKg);
        batch.setStandards(List.of("VietGAP", "HACCP", "ISO-22000:2018"));
        batch.getDynamicAttributes().putAll(dynamicAttrs);

        Map<String, Object> cert = new LinkedHashMap<>();
        cert.put("name", "Chứng nhận An toàn Chuỗi thực phẩm TP.HCM");
        cert.put("cert_no", "SAFE-FOOD-2026-" + batchCode.substring(batchCode.length() - 3));
        cert.put("issuer", "Sở An Toàn Thực Phẩm TP.HCM");
        cert.put("valid_until", "2027-12-31");
        batch.getCertifications().add(cert);

        String primaryStore = (supermarkets != null && !supermarkets.isEmpty())
                ? supermarkets.get(0)
                : "Co.opmart Huỳnh Tấn Phát (Quận 7)";
        String driverUsername = resolveDriverUsername(driverName, vehiclePlate);
        batch.getTransportJourney().put("vehicle_plate", vehiclePlate != null ? vehiclePlate : "");
        batch.getTransportJourney().put("driver_name", driverName != null ? driverName : "");
        batch.getTransportJourney().put("driver_username", driverUsername);
        batch.getTransportJourney().put("destination_store", primaryStore);
        batch.getTransportJourney().put("door_open", false);

        double[] farmCoordsInit = resolveFarmCoordinates(farmName, category);
        double[] storeCoordsInit = resolveStoreCoordinates(primaryStore);
        int initDistanceKm = resolveRegionalDistanceKm(farmName, farmCoordsInit, storeCoordsInit);
        batch.getTransportJourney().put("origin_coords", List.of(farmCoordsInit[0], farmCoordsInit[1]));
        batch.getTransportJourney().put("dest_coords", List.of(storeCoordsInit[0], storeCoordsInit[1]));
        batch.getTransportJourney().put("distance_km", initDistanceKm);

        String resolvedDevId = (vehiclePlate != null && !vehiclePlate.isBlank())
                ? MqttIngestionService.deriveDeviceId(null, vehiclePlate, batchCode)
                : "";
        if (hasCompletedTransport) {
            String loadTs = Instant.now().minus(6, ChronoUnit.HOURS).minus(10, ChronoUnit.MINUTES).toString();
            String depTs = Instant.now().minus(6, ChronoUnit.HOURS).toString();
            String arrTs = Instant.now().minus(3, ChronoUnit.HOURS).toString();
            batch.getTransportJourney().put("iot_device_id", resolvedDevId);
            batch.getTransportJourney().put("route", farmName + " -> " + primaryStore + " (" + initDistanceKm + " km)");
            batch.getTransportJourney().put("status", "DELIVERED");
            batch.getTransportJourney().put("loading_confirmed", true);
            batch.getTransportJourney().put("loading_confirmed_at", loadTs);
            batch.getTransportJourney().put("delivery_started_at", depTs);
            batch.getTransportJourney().put("departed_at", depTs);
            batch.getTransportJourney().put("arrived_at", arrTs);
            batch.getTransportJourney().put("delivery_ended_at", arrTs);
            batch.getTransportJourney().put("completed_at", arrTs);
        } else {
            batch.getTransportJourney().put("iot_device_id", resolvedDevId);
            batch.getTransportJourney().put("route", "Đang lưu kho ban đầu tại " + farmName);
            batch.getTransportJourney().put("status", finalStatus);
            batch.getTransportJourney().put("loading_confirmed", false);
            batch.getQcInspection().clear();
        }

        List<FoodBatchDocument.ItemQrSerial> items = blockchainLedgerService.appendItemQrSerialsOnBatch(
                batch, 5, batch.getUnitWeightKg() != null ? batch.getUnitWeightKg() : weightKg, price);
        if (isSoldOut) {
            items.forEach(i -> i.setStatus("SOLD_SEAL_VOID"));
        } else if (isRecalled) {
            items.forEach(i -> i.setStatus("RECALLED"));
        } else if (isStockedOnShelf) {
            items.forEach(i -> i.setStatus("ON_SHELF"));
        }
        blockchainLedgerService.saveFoodBatch(batch);

        double[] coords = resolveFarmCoordinates(farmName, category);
        double farmLat = coords[0];
        double farmLon = coords[1];
        double[] destCoords = resolveStoreCoordinates(primaryStore);
        double destLat = destCoords[0];
        double destLon = destCoords[1];

        List<SensorTelemetryDto> seededTelemetry = new ArrayList<>();
        if (hasCompletedTransport) {
            double batchTotalWt = batch.getTotalWeightKg() != null && batch.getTotalWeightKg() > 0
                    ? batch.getTotalWeightKg()
                    : 0.0;
            int totalPts = isHeavyBreachDemo ? 20 : 15;
            for (int i = totalPts; i >= 1; i--) {
                SensorTelemetryDto t = new SensorTelemetryDto();
                t.setBatchCode(batchCode);
                t.setCategoryCode(category);
                t.setDeviceId(resolvedDevId);
                t.setVehicleId(vehiclePlate);
                t.setProductName(productName);
                double progress = (double) (totalPts - i) / Math.max(1, totalPts - 1);
                double wave = Math.sin(i * 0.85) * 0.25;
                double tempVal = isHeavyBreachDemo ? (avgTemp + (i % 4) * 1.1) : (avgTemp + wave);
                double humVal = isHeavyBreachDemo ? Math.min(99.0, avgHum + (i % 3) * 1.4) : (avgHum + wave * 1.2);
                double gasVal = isHeavyBreachDemo ? (avgGas + (i % 4) * 3.5) : (avgGas + wave * 0.8);
                t.setTemperature(Math.round(tempVal * 10.0) / 10.0);
                t.setHumidity(Math.round(humVal * 10.0) / 10.0);
                t.setGasType(gasType);
                t.setGasPpm("NONE".equals(gasType) ? 0.0 : Math.max(0.0, Math.round(gasVal * 10.0) / 10.0));
                t.setWeightKg(batchTotalWt);
                t.setDoorOpen(isHeavyBreachDemo && (i % 4 == 0));
                t.setIsBreached(isHeavyBreachDemo);
                t.setRelayCooling(isHeavyBreachDemo);
                t.setAlertTriggered(isHeavyBreachDemo ? "BREACH" : "NORMAL");
                t.setLatitude(Math.round((farmLat + progress * (destLat - farmLat)) * 10000.0) / 10000.0);
                t.setLongitude(Math.round((farmLon + progress * (destLon - farmLon)) * 10000.0) / 10000.0);
                t.setTimestamp(Instant.now().minus(i * 15L, ChronoUnit.MINUTES));
                cassandraTelemetryService.appendTelemetryRow(t);
                seededTelemetry.add(t);
            }
        }

        blockchainLedgerService.mintBlock(
                batchCode,
                "GENESIS_BATCH_CREATED",
                farmName,
                "PRODUCER",
                Map.of(
                        "productName", productName,
                        "category", category,
                        "unitCount", batch.getUnitCount(),
                        "packageCount", batch.getPackageCount(),
                        "totalWeightKg", batch.getTotalWeightKg(),
                        "unitPrice", batch.getUnitPrice(),
                        "attributes", dynamicAttrs),
                List.of("GENESIS|" + batchCode));

        if (hasCompletedTransport) {
            List<String> merkleLeaves = cassandraTelemetryService.buildMerkleLeavesForBatch(batchCode);
            double realAvgTemp = Math.round(seededTelemetry.stream().filter(t -> t.getTemperature() != null)
                    .mapToDouble(SensorTelemetryDto::getTemperature).average().orElse(avgTemp) * 10.0) / 10.0;
            double realAvgHum = Math.round(seededTelemetry.stream().filter(t -> t.getHumidity() != null)
                    .mapToDouble(SensorTelemetryDto::getHumidity).average().orElse(avgHum) * 10.0) / 10.0;
            double realAvgGas = Math.round(seededTelemetry.stream().filter(t -> t.getGasPpm() != null)
                    .mapToDouble(SensorTelemetryDto::getGasPpm).average().orElse(avgGas) * 10.0) / 10.0;

            blockchainLedgerService.mintBlock(
                    batchCode,
                    "COLD_CHAIN_IOT_SYNCED",
                    "Xe tải lạnh " + vehiclePlate + " (" + resolvedDevId + ")",
                    "LOGISTICS_DRIVER",
                    Map.of("vehiclePlate", vehiclePlate, "avgTempC", realAvgTemp, "avgHumidity", realAvgHum, "gasType",
                            gasType, "avgGasPpm", realAvgGas),
                    merkleLeaves);

            String canonicalCat = MqttIngestionService.normalizeCategoryAlias(category);
            StorageProfile profile = profileRepository.findById(canonicalCat).orElse(null);
            List<SensorTelemetryDto> history = cassandraTelemetryService.getTelemetryByBatch(batchCode);
            Map<String, Object> aiEval = aiShelfLifePredictionService.evaluateBatchFreshnessAndTti(batchCode, profile,
                    history);

            if (hasPassedQc) {
                batch.getQcInspection().put("inspector", "Trần Minh Khoa (QA/QC)");
                batch.getQcInspection().put("supermarketName", primaryStore);
                batch.getQcInspection().put("microbiologicalTest", "Đạt chuẩn An toàn Vi sinh & Cảm quan QCVN");
                batch.getQcInspection().put("reason", "Đạt chuẩn chuỗi lạnh");
                batch.getQcInspection().put("ttiFreshnessScore", aiEval.get("ttiFreshnessScore"));
                batch.getQcInspection().put("remainingShelfLifeHours", aiEval.get("remainingShelfLifeHours"));
                batch.getQcInspection().put("decision", "ACCEPTED");
                String inspectedTs = Instant.now().minus(2, ChronoUnit.HOURS).toString();
                batch.getQcInspection().put("inspectedAt", inspectedTs);
                batch.getQcInspection().put("signedAt", inspectedTs);
                blockchainLedgerService.saveFoodBatch(batch);

                blockchainLedgerService.mintBlock(
                        batchCode,
                        "INBOUND_QC_SMART_CONTRACT_APPROVED",
                        "Trần Minh Khoa (Cổng Nhập Kho Siêu Thị)",
                        "QC_INSPECTOR",
                        Map.of(
                                "decision", "ACCEPTED",
                                "supermarketName", primaryStore,
                                "reason", "Đạt chuẩn chuỗi lạnh",
                                "ttiFreshnessScore", aiEval.get("ttiFreshnessScore"),
                                "remainingShelfLifeHours", aiEval.get("remainingShelfLifeHours"),
                                "telemetrySamplesVerified", history.size()),
                        merkleLeaves);
            } else if (isRejectedQc) {
                String rejectReason = isRecalled
                        ? "Vi phạm nhiệt độ và nồng độ khí C2H4 vượt ngưỡng bảo quản, đã thực thi thu hồi khẩn cấp."
                        : "Vi phạm chuỗi lạnh & chỉ số NH3 vượt ngưỡng Smart Contract KCS (<50% TTI), yêu cầu Nhà sản xuất xác nhận thu hồi.";
                batch.getQcInspection().put("inspector", "Trần Minh Khoa (QA/QC)");
                batch.getQcInspection().put("supermarketName", primaryStore);
                batch.getQcInspection().put("ttiFreshnessScore", aiEval.get("ttiFreshnessScore"));
                batch.getQcInspection().put("remainingShelfLifeHours", aiEval.get("remainingShelfLifeHours"));
                batch.getQcInspection().put("decision", "REJECTED");
                batch.getQcInspection().put("reason", rejectReason);
                String inspectedTs = Instant.now().minus(2, ChronoUnit.HOURS).toString();
                batch.getQcInspection().put("inspectedAt", inspectedTs);
                batch.getQcInspection().put("signedAt", inspectedTs);
                if (isRecalled) {
                    batch.getDynamicAttributes().put("recall_reason", rejectReason);
                    batch.getDynamicAttributes().put("recalled_by", "farm_dalat");
                    batch.getDynamicAttributes().put("recalled_at", Instant.now().minus(1, ChronoUnit.HOURS).toString());
                    batch.getQcInspection().put("recalledAt", Instant.now().minus(1, ChronoUnit.HOURS).toString());
                }
                blockchainLedgerService.saveFoodBatch(batch);

                blockchainLedgerService.mintBlock(
                        batchCode,
                        "INBOUND_QC_REJECTED_BY_SMART_CONTRACT",
                        "Trần Minh Khoa (Cổng Nhập Kho Siêu Thị)",
                        "QC_INSPECTOR",
                        Map.of(
                                "decision", "REJECTED",
                                "supermarketName", primaryStore,
                                "reason", rejectReason,
                                "ttiFreshnessScore", aiEval.get("ttiFreshnessScore"),
                                "telemetrySamplesVerified", history.size()),
                        merkleLeaves);

                if (isRecalled) {
                    blockchainLedgerService.mintBlock(
                            batchCode,
                            "BATCH_RECALLED_BY_PRODUCER",
                            farmName,
                            "PRODUCER",
                            Map.of(
                                    "reason", rejectReason,
                                    "blacklistedItemsCount", items.size()),
                            merkleLeaves);
                    List<String> recallSerials = items.stream().map(FoodBatchDocument.ItemQrSerial::getSerialCode).collect(Collectors.toList());
                    redisPolyglotService.hydratePersistedSerials(Collections.emptyList(), recallSerials);
                }
            }

            if (isStockedOnShelf) {
                String shelfName = (shelves != null && !shelves.isEmpty()) ? shelves.get(0) : ("Kệ " + category);
                double remHours = (aiEval.get("remainingShelfLifeHours") instanceof Number rn)
                        ? rn.doubleValue()
                        : (profile != null && profile.getBaseShelfLifeHours() != null
                                ? profile.getBaseShelfLifeHours().doubleValue() : 168.0);
                batch.getShelfAllocation().put("shelf_name", shelfName);
                batch.getShelfAllocation().put("staff_name", "Đỗ Quốc Bảo");
                batch.getShelfAllocation().put("stocked_at", Instant.now().minus(90, ChronoUnit.MINUTES).toString());
                batch.getShelfAllocation().put("remaining_hours", remHours);
                blockchainLedgerService.saveFoodBatch(batch);

                blockchainLedgerService.mintBlock(
                        batchCode,
                        "SHELF_STOCKED_FEFO_ACTIVE",
                        "Đỗ Quốc Bảo (" + shelfName + ")",
                        "SHELF_OPERATOR",
                        Map.of("shelf", shelfName, "staffName", "Đỗ Quốc Bảo", "unitCount", batch.getUnitCount(),
                                "itemQrCount", items.size(), "fefoRemainingHours", remHours),
                        merkleLeaves);

                List<String> serialCodes = items.stream().map(FoodBatchDocument.ItemQrSerial::getSerialCode)
                        .collect(Collectors.toList());
                neo4jSupplyChainService.upsertBatchToGraph(
                        batchCode,
                        productName,
                        category,
                        farmName,
                        vehiclePlate,
                        List.of(primaryStore),
                        List.of(shelfName),
                        serialCodes);

                if (!isSoldOut) {
                    redisPolyglotService.updateFefoPriorityQueue(category, batchCode, remHours);
                } else {
                    redisPolyglotService.removeFromFefoQueue(category, batchCode);
                    Instant soldTs = Instant.now().minus(25, ChronoUnit.MINUTES);
                    List<String> soldSerials = new ArrayList<>();
                    List<String> seededReceiptIds = new ArrayList<>();
                    int sIdx = 1;
                    for (FoodBatchDocument.ItemQrSerial it : items) {
                        it.setStatus("SOLD_SEAL_VOID");
                        soldSerials.add(it.getSerialCode());
                        String receiptId = String.format("POS-INV-SEED-%03d", sIdx++);
                        seededReceiptIds.add(receiptId);
                        com.smartchain.entity.OrderItem oi = new com.smartchain.entity.OrderItem(
                                receiptId,
                                it.getSerialCode(),
                                batchCode,
                                category,
                                productName,
                                it.getWeightKg() != null ? it.getWeightKg() : weightKg,
                                price,
                                "SOLD_SEAL_VOID");
                        oi.setCashierId("pos_01");
                        oi.setSoldAt(soldTs.plusSeconds(sIdx * 10L));
                        orderItemRepository.save(oi);
                        neo4jSupplyChainService.recordPosCheckoutItem(batchCode, it.getSerialCode(), receiptId);
                    }
                    blockchainLedgerService.saveFoodBatch(batch);
                    redisPolyglotService.hydratePersistedSerials(soldSerials, Collections.emptyList());
                    blockchainLedgerService.mintBlock(
                            batchCode,
                            "POS_ITEM_SOLD_SEAL_VOID",
                            "Quầy Thu Ngân Nguyễn Mai Anh (pos_01)",
                            "CASHIER",
                            Map.of(
                                    "soldUnits", items.size(),
                                    "cashier", "pos_01",
                                    "receiptId", seededReceiptIds.isEmpty() ? "" : seededReceiptIds.get(0),
                                    "sealStatus", "VOID",
                                    "totalRevenueVnd", Math.round(items.size() * price)),
                            soldSerials);
                }
            } else {
                List<String> serialCodes = items.stream().map(FoodBatchDocument.ItemQrSerial::getSerialCode)
                        .collect(Collectors.toList());
                neo4jSupplyChainService.upsertBatchToGraph(
                        batchCode,
                        productName,
                        category,
                        farmName,
                        vehiclePlate,
                        List.of(primaryStore),
                        Collections.emptyList(),
                        serialCodes);
                if (isRecalled) {
                    String recallReason = String.valueOf(batch.getDynamicAttributes().getOrDefault("recall_reason",
                            "Vi phạm chuỗi lạnh, đã thu hồi khẩn cấp"));
                    neo4jSupplyChainService.executeEmergencyRecall(batchCode, recallReason);
                }
            }
        } else {
            List<String> serialCodes = items.stream().map(FoodBatchDocument.ItemQrSerial::getSerialCode)
                    .collect(Collectors.toList());
            neo4jSupplyChainService.upsertBatchToGraph(
                    batchCode,
                    productName,
                    category,
                    farmName,
                    vehiclePlate,
                    Collections.emptyList(),
                    Collections.emptyList(),
                    serialCodes);
        }
    }

    private void applyPackagingProfile(FoodBatchDocument batch, String batchCode, String category, double price,
            double unitWeightKg) {
        int packageCount;
        double weightPerPackageKg;
        String packageUnit;
        int unitsPerPackage;

        switch (batchCode) {
            case "LOT-VEG-2026-001":
            case "LOT-VEG-2026-006":
            case "LOT-VEG-2026-007":
            case "LOT-VEG-2026-008":
                packageCount = 60;
                weightPerPackageKg = 10.0;
                packageUnit = "Thùng carton VietGAP 5 lớp";
                unitsPerPackage = 20;
                break;
            case "LOT-VEG-2026-002":
                packageCount = 50;
                weightPerPackageKg = 8.0;
                packageUnit = "Thùng carton lạnh lót mút chống dập";
                unitsPerPackage = 16;
                break;
            case "LOT-VEG-2026-003":
                packageCount = 70;
                weightPerPackageKg = 12.0;
                packageUnit = "Thùng carton lót rơm bảo quản";
                unitsPerPackage = 12;
                break;
            case "LOT-VEG-2026-004":
            case "LOT-VEG-2026-005":
                packageCount = 50;
                weightPerPackageKg = 10.0;
                packageUnit = "Thùng carton đục lỗ thông khí";
                unitsPerPackage = 10;
                break;
            case "LOT-MEAT-2026-001":
            case "LOT-MEAT-2026-002":
            case "LOT-MEAT-2026-004":
            case "LOT-MEAT-2026-005":
            case "LOT-MEAT-2026-006":
                packageCount = 60;
                weightPerPackageKg = 10.0;
                packageUnit = "Thùng bảo ôn Chilled kháng khuẩn";
                unitsPerPackage = 20;
                break;
            case "LOT-MEAT-2026-003":
                packageCount = 50;
                weightPerPackageKg = 15.0;
                packageUnit = "Thùng bảo ôn chân không Chilled";
                unitsPerPackage = 30;
                break;
            case "LOT-SEA-2026-001":
                packageCount = 25;
                weightPerPackageKg = 12.0;
                packageUnit = "Thùng oxy giữ ẩm bọc xốp";
                unitsPerPackage = 10;
                break;
            case "LOT-SEA-2026-002":
            case "LOT-SEA-2026-004":
            case "LOT-SEA-2026-005":
                packageCount = 40;
                weightPerPackageKg = 12.0;
                packageUnit = "Thùng xốp bảo ôn ướp đá gel";
                unitsPerPackage = 30;
                break;
            case "LOT-SEA-2026-003":
                packageCount = 20;
                weightPerPackageKg = 15.0;
                packageUnit = "Thùng xốp bảo ôn chuyên dụng sống";
                unitsPerPackage = 6;
                break;
            case "LOT-DAIRY-2026-001":
                packageCount = 40;
                weightPerPackageKg = 8.0;
                packageUnit = "Thùng xốp lạnh mini cách nhiệt";
                unitsPerPackage = 32;
                break;
            case "LOT-DAIRY-2026-002":
            case "LOT-DAIRY-2026-004":
                packageCount = 60;
                weightPerPackageKg = 8.0;
                packageUnit = "Thùng xốp lót đá khô bảo quản men";
                unitsPerPackage = 20;
                break;
            case "LOT-DAIRY-2026-003":
                packageCount = 70;
                weightPerPackageKg = 12.0;
                packageUnit = "Két bơ sữa chuyên dụng tiêu chuẩn";
                unitsPerPackage = 12;
                break;
            case "LOT-FROZEN-2026-001":
                packageCount = 50;
                weightPerPackageKg = 12.0;
                packageUnit = "Thùng carton xuất khẩu IQF";
                unitsPerPackage = 24;
                break;
            case "LOT-FROZEN-2026-002":
            case "LOT-FROZEN-2026-003":
                packageCount = 80;
                weightPerPackageKg = 10.0;
                packageUnit = "Thùng carton đông lạnh sâu IQF";
                unitsPerPackage = 20;
                break;
            case "LOT-DELI-2026-001":
                packageCount = 25;
                weightPerPackageKg = 15.0;
                packageUnit = "Thùng giữ nhiệt nhôm inox cách nhiệt";
                unitsPerPackage = 10;
                break;
            case "LOT-DELI-2026-002":
            case "LOT-DELI-2026-003":
                packageCount = 30;
                weightPerPackageKg = 12.0;
                packageUnit = "Thùng giữ nhiệt chân không Deli";
                unitsPerPackage = 10;
                break;
            default:
                packageCount = 50;
                weightPerPackageKg = 10.0;
                packageUnit = "Thùng carton tiêu chuẩn";
                unitsPerPackage = 20;
                break;
        }

        double totalWeight = packageCount * weightPerPackageKg;
        batch.setPackageCount(packageCount);
        batch.setWeightPerPackageKg(weightPerPackageKg);
        batch.setPackageUnit(packageUnit);
        batch.setUnitsPerPackage(unitsPerPackage);
        batch.setTotalWeightKg(totalWeight);
        batch.setUnitCount(packageCount * unitsPerPackage);
        batch.setUnitWeightKg(
                unitWeightKg > 0 ? unitWeightKg : Math.round((weightPerPackageKg / unitsPerPackage) * 100.0) / 100.0);
    }

    private void hydrateRedisFromPersistedState() {
        try {
            Set<String> soldSerials = new LinkedHashSet<>();
            Set<String> recalledSerials = new LinkedHashSet<>();

            List<com.smartchain.entity.OrderItem> allOrderItems = orderItemRepository.findAll();
            for (com.smartchain.entity.OrderItem o : allOrderItems) {
                String sCode = o.getSerialCode() != null ? o.getSerialCode().trim() : "";
                String oSt = o.getStatus() != null ? o.getStatus().toUpperCase() : "";
                if (!sCode.isEmpty() && (oSt.contains("SOLD") || oSt.contains("VOID"))) {
                    soldSerials.add(sCode);
                }
            }

            List<FoodBatchDocument> allBatches = blockchainLedgerService.findAllBatches();
            for (FoodBatchDocument b : allBatches) {
                String st = b.getStatus() != null ? b.getStatus().trim().toUpperCase() : "";
                boolean batchRecalled = st.contains("RECALL") || "QC_REJECTED".equals(st);

                if (b.getItemQrSerials() != null) {
                    for (FoodBatchDocument.ItemQrSerial item : b.getItemQrSerials()) {
                        String ist = item.getStatus() != null ? item.getStatus().toUpperCase() : "";
                        if (ist.contains("SOLD") || ist.contains("VOID")) {
                            soldSerials.add(item.getSerialCode());
                        }
                        if (batchRecalled || ist.contains("RECALL") || ist.contains("BLACKLIST")) {
                            recalledSerials.add(item.getSerialCode());
                        }
                    }
                }

                if ("ON_SHELF".equals(st)) {
                    String normCat = b.getCategory() != null
                            ? MqttIngestionService.normalizeCategoryAlias(b.getCategory())
                            : null;
                    StorageProfile profile = normCat != null
                            ? profileRepository.findById(normCat).orElse(null)
                            : null;
                    List<SensorTelemetryDto> history = cassandraTelemetryService.getTelemetryByBatch(b.getBatchCode());
                    Map<String, Object> aiEval = aiShelfLifePredictionService
                            .evaluateBatchFreshnessAndTti(b.getBatchCode(), profile, history);
                    double remHours = aiEval.get("remainingShelfLifeHours") instanceof Number n
                            ? n.doubleValue()
                            : (profile != null && profile.getBaseShelfLifeHours() != null
                                    ? profile.getBaseShelfLifeHours().doubleValue() : 0.0);
                    redisPolyglotService.updateFefoPriorityQueue(b.getCategory(), b.getBatchCode(), remHours);
                } else {
                    redisPolyglotService.removeFromFefoQueue(b.getCategory(), b.getBatchCode());
                }
            }

            redisPolyglotService.hydratePersistedSerials(soldSerials, recalledSerials);
            log.info("[REDIS-HYDRATE] Synced {} sold serials & {} recalled serials from persistent DBs.",
                    soldSerials.size(), recalledSerials.size());
        } catch (Exception e) {
            log.warn("[REDIS-HYDRATE] Non-fatal error hydrating Redis state: {}", e.getMessage());
        }
    }

    private int resolveRegionalDistanceKm(String farmName, double[] fromCoords, double[] toCoords) {
        String farm = farmName != null ? farmName.toLowerCase() : "";
        if (farm.contains("cầu đất") || farm.contains("tuyền lâm") || farm.contains("bio-fresh"))
            return 311;
        if (farm.contains("dalat hasfarm") || farm.contains("đà lạt") || farm.contains("langbiang"))
            return 301;
        if (farm.contains("dalatmilk") || farm.contains("tu tra") || farm.contains("bò sữa"))
            return 274;
        if (farm.contains("organica") || farm.contains("đơn dương"))
            return 282;
        if (farm.contains("bảo lộc"))
            return 186;
        if (farm.contains("nha trang") || farm.contains("vân phong") || farm.contains("khánh hòa"))
            return 445;
        if (farm.contains("ba mọi") || farm.contains("ninh thuận") || farm.contains("ninh phước"))
            return 309;
        if (farm.contains("thành đạt") || farm.contains("đắk lắk") || farm.contains("cư m'gar"))
            return 384;
        if (farm.contains("bình phước") || farm.contains("cpv") || farm.contains("chơn thành")) {
            if (toCoords != null && toCoords.length >= 2 && toCoords[0] < 10.84) {
                return 85;
            }
            return 84;
        }
        if (farm.contains("tây ninh") || farm.contains("baf") || farm.contains("tân châu"))
            return 111;
        if (farm.contains("lothamilk") || farm.contains("long thành") || farm.contains("tam phước") || farm.contains("đồng nai")) {
            if (toCoords != null && toCoords.length >= 2 && toCoords[0] > 10.82) {
                return 22;
            }
            return 36;
        }
        if (farm.contains("long an") || farm.contains("đức hòa") || farm.contains("tân đức") || farm.contains("meatdeli")) {
            if (toCoords != null && toCoords.length >= 2) {
                if (toCoords[0] < 10.72) return 48;
                if (toCoords[0] > 10.76) return 41;
            }
            return 44;
        }
        if (farm.contains("lái thiêu") || farm.contains("bình dương") || farm.contains("thuận an") || farm.contains("central kitchen")) {
            if (toCoords != null && toCoords.length >= 2) {
                if (toCoords[0] < 10.72) return 24;
                if (toCoords[0] > 10.81) return 11;
            }
            return 17;
        }
        if (farm.contains("cái bè") || farm.contains("hòa lộc") || farm.contains("tiền giang") || farm.contains("mekong"))
            return 104;
        if (farm.contains("hiệp phước") || farm.contains("nhà bè")) {
            if (toCoords != null && toCoords.length >= 2 && toCoords[0] < 10.72) {
                return 10;
            }
            return 12;
        }
        if (farm.contains("cát lái") || farm.contains("tân cảng") || farm.contains("biển đông"))
            return 11;
        if (farm.contains("tân phú") || farm.contains("cầu tre")) {
            if (toCoords != null && toCoords.length >= 2 && toCoords[1] < 106.64) {
                return 7;
            }
            return 13;
        }
        if (farm.contains("scsc") || farm.contains("tân sơn nhất") || farm.contains("tân bình")) {
            if (toCoords != null && toCoords.length >= 2 && toCoords[0] > 10.775) {
                return 6;
            }
            return 9;
        }
        if (fromCoords != null && toCoords != null && fromCoords.length >= 2 && toCoords.length >= 2) {
            double r = 6371.0;
            double dLat = Math.toRadians(toCoords[0] - fromCoords[0]);
            double dLon = Math.toRadians(toCoords[1] - fromCoords[1]);
            double a = Math.sin(dLat / 2) * Math.sin(dLat / 2)
                    + Math.cos(Math.toRadians(fromCoords[0])) * Math.cos(Math.toRadians(toCoords[0]))
                            * Math.sin(dLon / 2) * Math.sin(dLon / 2);
            double straight = 2 * r * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
            return (int) Math.max(6, Math.round(straight * 1.25));
        }
        return 44;
    }

    private void reconcileBatchConsistency() {
        int normalizedCount = 0;
        for (FoodBatchDocument batch : blockchainLedgerService.findAllBatches()) {
            boolean modified = false;
            Integer pkgCount = batch.getPackageCount();
            Double wpp = batch.getWeightPerPackageKg();
            Double totalWt = batch.getTotalWeightKg();
            if (pkgCount != null && pkgCount > 0 && totalWt != null && totalWt > 0) {
                double expectedTotal = pkgCount * (wpp != null ? wpp : 0.0);
                if (Math.abs(expectedTotal - totalWt) > 0.05) {
                    batch.setWeightPerPackageKg(Math.round((totalWt / pkgCount) * 100.0) / 100.0);
                    modified = true;
                }
            }
            if (batch.getUnitCount() != null && batch.getUnitCount() > 0 && totalWt != null && totalWt > 0) {
                double expectedUnitWt = Math.max(0.05, Math.round((totalWt / batch.getUnitCount()) * 100.0) / 100.0);
                if (batch.getUnitWeightKg() == null || Math.abs(batch.getUnitWeightKg() - expectedUnitWt) > 0.05) {
                    batch.setUnitWeightKg(expectedUnitWt);
                    modified = true;
                }
            }
            if (batch.getTransportJourney() == null) {
                batch.setTransportJourney(new LinkedHashMap<>());
                modified = true;
            }
            String dest = String.valueOf(batch.getTransportJourney().getOrDefault("destination_store", "")).trim();
            if (dest.isEmpty() || "null".equalsIgnoreCase(dest) || "Kho Tiếp Nhận Siêu Thị".equalsIgnoreCase(dest) || "Siêu Thị Co.opmart Quận 7".equalsIgnoreCase(dest)) {
                dest = "Co.opmart Huỳnh Tấn Phát (Quận 7)";
                batch.getTransportJourney().put("destination_store", dest);
                modified = true;
            }
            double[] originCoords = resolveFarmCoordinates(batch.getFarmName(), batch.getCategory());
            double[] destCoords = resolveStoreCoordinates(dest);
            int expectedDistKm = resolveRegionalDistanceKm(batch.getFarmName(), originCoords, destCoords);
            Object distObj = batch.getTransportJourney().get("distance_km");
            int distKm = distObj instanceof Number n ? n.intValue() : 0;
            if (distKm <= 0 || distKm != expectedDistKm) {
                distKm = expectedDistKm;
                batch.getTransportJourney().put("distance_km", distKm);
                modified = true;
            }
            String route = String.valueOf(batch.getTransportJourney().getOrDefault("route", "")).trim();
            if (route.isEmpty() || "null".equalsIgnoreCase(route) || route.contains("Kho Tiếp Nhận Siêu Thị")) {
                String originName = batch.getFarmName() != null && !batch.getFarmName().isBlank()
                        ? batch.getFarmName().trim()
                        : "Cơ sở sản xuất";
                batch.getTransportJourney().put("route", originName + " -> " + dest + " (" + distKm + " km)");
                modified = true;
            }
            if (modified) {
                blockchainLedgerService.saveFoodBatch(batch);
                normalizedCount++;
            }
        }
        if (normalizedCount > 0) {
            log.info("[BATCH-RECONCILE] Normalized weight & route consistency for {} persisted batch(es).",
                    normalizedCount);
        }
    }

    private String resolveDriverUsername(String driverName, String vehiclePlate) {
        String name = driverName != null ? driverName.trim().toLowerCase() : "";
        String plate = vehiclePlate != null ? vehiclePlate.trim().toUpperCase() : "";
        if (name.contains("hoàng nam") || "49C-567.89".equals(plate)) return "driver_01";
        if (name.contains("phạm tài xế") || "51D-998.12".equals(plate)) return "driver_02";
        if (name.contains("trần văn lái") || "62C-334.55".equals(plate)) return "driver_03";
        if (name.contains("thành đạt") || "51C-777.99".equals(plate)) return "driver_04";
        if (name.contains("quốc huy") || "49C-112.33".equals(plate)) return "driver_05";
        if (name.contains("gia bảo") || "61C-889.01".equals(plate)) return "driver_06";
        if (!plate.isEmpty()) {
            return userRepository.findAll().stream()
                    .filter(u -> u.getRole() != null && "LOGISTICS_DRIVER".equalsIgnoreCase(u.getRole().getRoleName()))
                    .filter(u -> plate.equalsIgnoreCase(u.getAssignedEntity() != null ? u.getAssignedEntity().trim() : ""))
                    .map(User::getUsername)
                    .findFirst()
                    .orElse("");
        }
        return "";
    }

    private void upgradeAllLegacyBlockchainSchemas() {
        int upgraded = 0;
        for (FoodBatchDocument batch : blockchainLedgerService.findAllBatches()) {
            try {
                if (blockchainLedgerService.upgradeLegacySchemaChainIfIntact(batch.getBatchCode())) {
                    upgraded++;
                }
            } catch (Exception e) {
                log.debug("[CHAIN-UPGRADE] Skipped batch {}: {}", batch.getBatchCode(), e.getMessage());
            }
        }
        if (upgraded > 0) {
            log.info("[CHAIN-UPGRADE] Upgraded {} legacy Blockchain ledger chain(s) to include actorRole in block hashes.", upgraded);
        }
    }

    private void reconcileLegacyBlockchainChains() {
        int repairedCount = 0;
        for (FoodBatchDocument batch : blockchainLedgerService.findAllBatches()) {
            try {
                List<String> leaves = cassandraTelemetryService.buildMerkleLeavesForBatch(batch.getBatchCode());
                if (blockchainLedgerService.reconcileLegacyChainAndMerkleAnchor(batch, leaves)) {
                    repairedCount++;
                }
            } catch (Exception e) {
                log.debug("[CHAIN-RECONCILE] Skipped batch {}: {}", batch.getBatchCode(), e.getMessage());
            }
        }
        if (repairedCount > 0) {
            log.info("[CHAIN-RECONCILE] Re-anchored and verified {} legacy Blockchain ledger chains.", repairedCount);
        }
    }
}
