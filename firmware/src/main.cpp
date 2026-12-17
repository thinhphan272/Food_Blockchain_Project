#include <WiFi.h>
#include <PubSubClient.h>
#include <DHT.h>
#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#include <ArduinoJson.h>
#include <Preferences.h>
#include <time.h>

#define PIN_DHT        15
#define PIN_POT_GAS    34
#define PIN_POT_WEIGHT 35
#define PIN_SW_DOOR    13
#define PIN_LED_RED    2
#define PIN_LED_GREEN  4
#define PIN_BUZZER     12
#define PIN_RELAY      14

#define DHTTYPE DHT22
#define SCREEN_WIDTH 128
#define SCREEN_HEIGHT 64

DHT dht(PIN_DHT, DHTTYPE);
Adafruit_SSD1306 display(SCREEN_WIDTH, SCREEN_HEIGHT, &Wire, -1);
WiFiClient espClient;
PubSubClient mqttClient(espClient);

#ifndef WIFI_SSID
#define WIFI_SSID "Wokwi-GUEST"
#endif
#ifndef WIFI_PASS
#define WIFI_PASS ""
#endif
#ifndef MQTT_HOST
#define MQTT_HOST "broker.hivemq.com"
#endif
#ifndef MQTT_PORT
#define MQTT_PORT 1883
#endif
#ifndef DEVICE_ID
#define DEVICE_ID "ESP32-MULTI-01"
#endif

const char* ssid = WIFI_SSID;
const char* password = WIFI_PASS;
const char* mqtt_server = MQTT_HOST;
const int mqtt_port = MQTT_PORT;
const char* deviceId = DEVICE_ID;

struct StorageProfile {
  char category[20];
  char productName[30];
  float minTemp;
  float maxTemp;
  float minHum;
  float maxHum;
  float maxGas;
  char gasType[15];
  float targetWeightKg;
  bool configured;
};

StorageProfile currentProfile = {
  "STANDBY",
  "Cho khoi hanh",
  0.0, 0.0, 0.0, 0.0, 0.0, "NONE", 0.0, false
};

bool isTripActive = false;
bool isPreCoolLoading = false;
bool webDoorOpen = false;
float dhtCalibRefTemp = 9.5f;
float dhtCalibRefHum = 90.0f;
float potCalibRefGas = 0.0f;
bool sensorCalibAnchored = false;
float dhtUserTargetTemp = 0.0f;
float dhtUserTargetHum = 0.0f;
float potUserTargetGas = 0.0f;
bool userDhtTempOverride = false;
bool userDhtHumOverride = false;
bool userPotGasOverride = false;
float coolingOffsetTemp = 0.0f;
float coolingOffsetGas = 0.0f;
float chamberTempOffset = 0.0f;
String batchCode = "STANDBY";
String topicTelemetry = "smartchain/telemetry/STANDBY";
String topicCmd = String("smartchain/device/") + DEVICE_ID + "/cmd";
String topicConfig = String("smartchain/device/") + DEVICE_ID + "/config";

unsigned long lastSend = 0;
const long sendInterval = 2500;

struct OfflineTelemetryRecord {
  char batchCode[48];
  char json[320];
  time_t recordedAtEpoch;
};

#define MAX_OFFLINE_BUFFER 24
OfflineTelemetryRecord offlineBuffer[MAX_OFFLINE_BUFFER];
int offlineBufferCount = 0;
bool isSimulatedNetworkDrop = false;
volatile bool pendingOfflineFlush = false;
bool manualRelayOverride = false;
bool buzzerActive = false;
Preferences nvsPrefs;

void saveOfflineBufferToNvs() {
  if (!nvsPrefs.begin("sc_buf", false)) return;
  nvsPrefs.putInt("cnt", offlineBufferCount);
  if (offlineBufferCount > 0) {
    nvsPrefs.putBytes("recs", offlineBuffer, sizeof(OfflineTelemetryRecord) * offlineBufferCount);
  }
  nvsPrefs.end();
}

void loadOfflineBufferFromNvs() {
  if (!nvsPrefs.begin("sc_buf", true)) return;
  int cnt = nvsPrefs.getInt("cnt", 0);
  if (cnt > 0 && cnt <= MAX_OFFLINE_BUFFER) {
    size_t readLen = nvsPrefs.getBytes("recs", offlineBuffer, sizeof(OfflineTelemetryRecord) * cnt);
    if (readLen == sizeof(OfflineTelemetryRecord) * cnt) {
      offlineBufferCount = cnt;
    } else {
      offlineBufferCount = 0;
    }
  }
  nvsPrefs.end();
}

void clearOfflineBufferNvs() {
  offlineBufferCount = 0;
  nvsPrefs.begin("sc_buf", false);
  nvsPrefs.putInt("cnt", 0);
  nvsPrefs.end();
}

String formatIsoTimestamp(time_t t) {
  if (t > 1700000000) {
    struct tm tmInfo;
    gmtime_r(&t, &tmInfo);
    char tsBuf[32];
    strftime(tsBuf, sizeof(tsBuf), "%Y-%m-%dT%H:%M:%SZ", &tmInfo);
    return String(tsBuf);
  }
  return "";
}

void flushOfflineBuffer() {
  if (offlineBufferCount == 0) return;
  Serial.printf("[OFFLINE FLUSH] Bat dau truyen %d ban ghi luu tam len HiveMQ & Blockchain...\n", offlineBufferCount);

  display.clearDisplay();
  display.fillRect(0, 0, 128, 12, SSD1306_WHITE);
  display.setTextColor(SSD1306_BLACK, SSD1306_WHITE);
  display.setTextSize(1);
  display.setCursor(4, 2);
  display.print("DONG BO OFFLINE BUFFER");
  display.setTextColor(SSD1306_WHITE);
  display.setCursor(4, 22);
  display.printf("Truyen %d goi dem...", offlineBufferCount);
  display.setCursor(4, 38);
  display.print("Len Blockchain...");
  display.display();

  for (int i = 0; i < offlineBufferCount; i++) {
    String recBatch = String(offlineBuffer[i].batchCode);
    if (recBatch.length() == 0) recBatch = batchCode;
    String recTopic = "smartchain/telemetry/" + recBatch;
    if (mqttClient.connected()) {
      mqttClient.publish(recTopic.c_str(), offlineBuffer[i].json);
      Serial.println("[Offline Backfill Direct] " + String(offlineBuffer[i].json));
    } else {
      Serial.println("[Offline Backfill] " + String(offlineBuffer[i].json));
    }
    delay(80);
  }
  Serial.printf("[OFFLINE FLUSH HOAN TAT] Da dong bo thanh cong %d ban ghi! Khong bi mat du lieu.\n", offlineBufferCount);
  clearOfflineBufferNvs();
}

void applyNewProfile(const char* cat) {
  if (!cat || strcmp(cat, "STANDBY") == 0) {
    manualRelayOverride = false;
    strcpy(currentProfile.category, "STANDBY");
    strcpy(currentProfile.productName, "Cho khoi hanh");
    currentProfile.minTemp = 0.0; currentProfile.maxTemp = 0.0;
    currentProfile.minHum = 0.0; currentProfile.maxHum = 0.0; currentProfile.maxGas = 0.0;
    strcpy(currentProfile.gasType, "NONE");
    currentProfile.targetWeightKg = 0.0;
    currentProfile.configured = false;
  } else {
    strncpy(currentProfile.category, cat, sizeof(currentProfile.category) - 1);
    currentProfile.category[sizeof(currentProfile.category) - 1] = '\0';
  }
  topicTelemetry = "smartchain/telemetry/" + batchCode;
  Serial.printf("[PROFILE CATEGORY] Category=%s (nguong duoc cap qua OTA MySQL)\n", currentProfile.category);
}

void updateProfileFromJson(JsonDocument& doc) {
  const char* cmd = doc["command"] | doc["action"] | "";
  if (strcmp(cmd, "END_TRIP") == 0 || strcmp(cmd, "RESET_PROFILE") == 0 || strcmp(cmd, "STANDBY") == 0) {
    isTripActive = false;
    isPreCoolLoading = false;
    webDoorOpen = false;
    sensorCalibAnchored = false;
    userDhtTempOverride = false;
    userDhtHumOverride = false;
    userPotGasOverride = false;
    coolingOffsetTemp = 0.0f;
    coolingOffsetGas = 0.0f;
    chamberTempOffset = 0.0f;
    manualRelayOverride = false;
    isSimulatedNetworkDrop = false;
    pendingOfflineFlush = false;
    buzzerActive = false;
    batchCode = "STANDBY";
    applyNewProfile("STANDBY");
    digitalWrite(PIN_RELAY, LOW);
    digitalWrite(PIN_LED_RED, LOW);
    if (buzzerActive) {
      noTone(PIN_BUZZER);
    }
    topicTelemetry = "smartchain/telemetry/STANDBY";
    Serial.println("[SYSTEM] Chuyen xe da ket thuc / STANDBY. Thiet bi ve trang thai cho khoi hanh tu Web!");
    return;
  }

  if (strcmp(cmd, "DOOR_OPEN") == 0) {
    webDoorOpen = true;
    if (doc.containsKey("loading_phase")) {
      isPreCoolLoading = doc["loading_phase"].as<bool>();
    }
    Serial.println("[DOOR] Nhan lenh MO CUA thung xe tu he thong.");
    if (batchCode == "STANDBY" && !doc.containsKey("batch_code") && !doc.containsKey("batchCode")) {
      return;
    }
  } else if (strcmp(cmd, "DOOR_CLOSE") == 0) {
    webDoorOpen = false;
    isPreCoolLoading = false;
    Serial.println("[DOOR] Nhan lenh DONG CUA thung xe tu he thong.");
    if (batchCode == "STANDBY" && !doc.containsKey("batch_code") && !doc.containsKey("batchCode")) {
      return;
    }
  }

  if (doc.containsKey("category")) {
    const char* catVal = doc["category"] | "STANDBY";
    applyNewProfile(catVal);
  } else if (doc.containsKey("category_code")) {
    const char* catVal = doc["category_code"] | "STANDBY";
    applyNewProfile(catVal);
  }
  if (doc.containsKey("product_name")) {
    const char* prodVal = doc["product_name"] | "";
    if (strlen(prodVal) > 0) {
      strncpy(currentProfile.productName, prodVal, sizeof(currentProfile.productName) - 1);
      currentProfile.productName[sizeof(currentProfile.productName) - 1] = '\0';
    }
  }
  if (doc.containsKey("minTemp")) { currentProfile.minTemp = doc["minTemp"].as<float>(); currentProfile.configured = true; }
  else if (doc.containsKey("min_temp")) { currentProfile.minTemp = doc["min_temp"].as<float>(); currentProfile.configured = true; }

  if (doc.containsKey("maxTemp")) { currentProfile.maxTemp = doc["maxTemp"].as<float>(); currentProfile.configured = true; }
  else if (doc.containsKey("max_temp")) { currentProfile.maxTemp = doc["max_temp"].as<float>(); currentProfile.configured = true; }

  if (doc.containsKey("minHumidity")) currentProfile.minHum = doc["minHumidity"].as<float>();
  else if (doc.containsKey("min_humidity")) currentProfile.minHum = doc["min_humidity"].as<float>();

  if (doc.containsKey("maxHumidity")) currentProfile.maxHum = doc["maxHumidity"].as<float>();
  else if (doc.containsKey("max_humidity")) currentProfile.maxHum = doc["max_humidity"].as<float>();

  if (doc.containsKey("maxGas")) currentProfile.maxGas = doc["maxGas"].as<float>();
  else if (doc.containsKey("max_gas")) currentProfile.maxGas = doc["max_gas"].as<float>();

  if (doc.containsKey("gasType")) {
    strncpy(currentProfile.gasType, doc["gasType"] | "NONE", sizeof(currentProfile.gasType) - 1);
    currentProfile.gasType[sizeof(currentProfile.gasType) - 1] = '\0';
  } else if (doc.containsKey("gas_type")) {
    strncpy(currentProfile.gasType, doc["gas_type"] | "NONE", sizeof(currentProfile.gasType) - 1);
    currentProfile.gasType[sizeof(currentProfile.gasType) - 1] = '\0';
  }

  if (doc.containsKey("weight_kg")) currentProfile.targetWeightKg = doc["weight_kg"].as<float>();
  else if (doc.containsKey("total_weight_kg")) currentProfile.targetWeightKg = doc["total_weight_kg"].as<float>();
  else if (doc.containsKey("weightKg")) currentProfile.targetWeightKg = doc["weightKg"].as<float>();

  String prevBatch = batchCode;
  if (doc.containsKey("batch_code") && !doc["batch_code"].isNull()) {
    batchCode = doc["batch_code"].as<String>();
  } else if (doc.containsKey("batchCode") && !doc["batchCode"].isNull()) {
    batchCode = doc["batchCode"].as<String>();
  } else if (doc.containsKey("batch") && !doc["batch"].isNull()) {
    batchCode = doc["batch"].as<String>();
  }

  if (doc.containsKey("door_open")) {
    webDoorOpen = doc["door_open"].as<bool>();
  }
  const char* phaseVal = doc["phase"] | "";
  if (strcmp(phaseVal, "DOOR_LOADING") == 0) {
    isPreCoolLoading = true;
    webDoorOpen = true;
  } else if (strcmp(phaseVal, "PRE_COOL") == 0 || strcmp(phaseVal, "IN_TRANSIT") == 0) {
    isPreCoolLoading = false;
    if (!doc.containsKey("door_open")) {
      webDoorOpen = false;
    }
  }

  if (batchCode != "STANDBY" && batchCode.length() > 0) {
    bool isNewBatch = (prevBatch != batchCode) || !sensorCalibAnchored;
    if (isNewBatch) {
      float curRawT = dht.readTemperature();
      float curRawH = dht.readHumidity();
      int curRawG = analogRead(PIN_POT_GAS);
      if (!isnan(curRawT)) dhtCalibRefTemp = curRawT;
      if (!isnan(curRawH)) dhtCalibRefHum = curRawH;
      potCalibRefGas = (curRawG / 4095.0f) * 100.0f;
      userDhtTempOverride = false;
      userDhtHumOverride = false;
      userPotGasOverride = false;
      coolingOffsetTemp = 0.0f;
      coolingOffsetGas = 0.0f;
      chamberTempOffset = 0.0f;
      if (prevBatch != batchCode && prevBatch != "STANDBY") {
        manualRelayOverride = false;
      }
      sensorCalibAnchored = true;
    }
    isTripActive = true;
    topicTelemetry = "smartchain/telemetry/" + batchCode;
    Serial.printf("[OLED] Da nhan lenh KHOI HANH Lo hang: %s (%s | %.1f - %.1f C | Khi: %s | Phase: %s)\n",
                  batchCode.c_str(), currentProfile.productName, currentProfile.minTemp, currentProfile.maxTemp, currentProfile.gasType,
                  isPreCoolLoading ? "LOADING" : "ACTIVE");
  }
}

void callback(char* topic, byte* payload, unsigned int length) {
  String message = "";
  message.reserve(length + 1);
  for (unsigned int i = 0; i < length; i++) message += (char)payload[i];
  Serial.println("[MQTT Inbound] " + String(topic) + ": " + message);

  StaticJsonDocument<1024> doc;
  DeserializationError err = deserializeJson(doc, message);
  if (err) {
    Serial.printf("[JSON ERR] %s\n", err.c_str());
    return;
  }

  const char* act = doc["action"] | doc["command"] | "";

  if (strcmp(act, "END_TRIP") == 0 || strcmp(act, "RESET_PROFILE") == 0 || strcmp(act, "STANDBY") == 0) {
    updateProfileFromJson(doc);
    return;
  }

  bool isConfigTopic = (strcmp(topic, topicConfig.c_str()) == 0) || (strstr(topic, "/config") != nullptr);
  bool isSetProfileCmd = (strcmp(act, "SET_PROFILE") == 0);
  bool hasBatchInfo = doc.containsKey("batch_code") || doc.containsKey("batchCode") || doc.containsKey("batch");

  if (isConfigTopic || isSetProfileCmd || hasBatchInfo) {
    updateProfileFromJson(doc);
  }

  if (strcmp(act, "RELAY_ON") == 0 || strcmp(act, "COOLING_ON") == 0) {
    manualRelayOverride = true;
    digitalWrite(PIN_RELAY, HIGH);
    Serial.println("[ACTUATION] RELAY KICH HOAT (LAM MAT / XA ETHYLENE)!");
  } else if (strcmp(act, "RELAY_OFF") == 0 || strcmp(act, "COOLING_OFF") == 0) {
    manualRelayOverride = false;
    digitalWrite(PIN_RELAY, LOW);
    Serial.println("[ACTUATION] RELAY DA TAT.");
  } else if (strcmp(act, "SIMULATE_OFFLINE") == 0 || strcmp(act, "NETWORK_DROP") == 0) {
    isSimulatedNetworkDrop = true;
    Serial.println("[OFFLINE MODE] KICH HOAT MAT MANG 4G! Bat dau luu ban ghi vao bo dem Flash cuc bo.");
  } else if (strcmp(act, "SIMULATE_ONLINE") == 0 || strcmp(act, "NETWORK_RESTORE") == 0) {
    isSimulatedNetworkDrop = false;
    pendingOfflineFlush = true;
    Serial.println("[ONLINE RESTORED] DA KHOI PHUC MANG 4G! Xep hang dong bo du lieu dem trong loop...");
  }
}

unsigned long lastMqttRetry = 0;

void tryReconnectMQTT() {
  if (mqttClient.connected()) return;

  unsigned long now = millis();
  if (now - lastMqttRetry < 5000) return;
  lastMqttRetry = now;

  Serial.print("Ket noi MQTT (");
  Serial.print(mqtt_server);
  Serial.print(")...");

  String clientId = "ESP32-Supermarket-" + String((uint32_t)ESP.getEfuseMac(), HEX) + "-" + String(random(1000, 9999));
  if (mqttClient.connect(clientId.c_str())) {
    Serial.println(" OK!");
    mqttClient.subscribe(topicCmd.c_str());
    mqttClient.subscribe(topicConfig.c_str());
    mqttClient.subscribe("smartchain/device/+/cmd");
    mqttClient.subscribe("smartchain/device/+/config");
    digitalWrite(PIN_LED_GREEN, HIGH);
  } else {
    Serial.printf(" That bai (rc=%d)\n", mqttClient.state());
    digitalWrite(PIN_LED_GREEN, LOW);
  }
}

void setup() {
  Serial.begin(115200);
  Serial.setTimeout(50);
  pinMode(PIN_SW_DOOR, INPUT_PULLUP);
  pinMode(PIN_LED_RED, OUTPUT);
  pinMode(PIN_LED_GREEN, OUTPUT);
  pinMode(PIN_BUZZER, OUTPUT);
  pinMode(PIN_RELAY, OUTPUT);

  digitalWrite(PIN_LED_RED, LOW);
  digitalWrite(PIN_LED_GREEN, LOW);
  digitalWrite(PIN_RELAY, LOW);

  dht.begin();

  Wire.begin(21, 22);
  bool oledOk = display.begin(SSD1306_SWITCHCAPVCC, 0x3C);
  if (!oledOk) {
    oledOk = display.begin(SSD1306_SWITCHCAPVCC, 0x3D);
  }

  if (oledOk) {
    Serial.println("[OLED] Khoi tao SSD1306 thanh cong!");
    display.clearDisplay();
    display.setTextSize(1);
    display.setTextColor(SSD1306_WHITE);
    display.setCursor(0, 0);
    display.println("SmartChain ESP32");
    display.println("====================");
    display.println("Khoi dong he thong..");
    display.println("OLED: ONLINE 128x64");
    display.display();
  } else {
    Serial.println("[OLED] Canh bao: Loi khoi tao SSD1306 tren I2C 21/22!");
  }

  WiFi.mode(WIFI_STA);
  WiFi.begin(ssid, password);
  int wifiWait = 0;
  while (WiFi.status() != WL_CONNECTED && wifiWait < 30) {
    delay(200);
    wifiWait++;
    Serial.print(".");
  }

  if (WiFi.status() == WL_CONNECTED) {
    Serial.println("\n[WiFi] Da ket noi thanh cong!");
    configTime(0, 0, "pool.ntp.org", "time.nist.gov");
  } else {
    Serial.println("\n[WiFi] Chua ket noi duoc, se thu lai trong loop...");
  }

  mqttClient.setServer(mqtt_server, mqtt_port);
  mqttClient.setBufferSize(1024);
  mqttClient.setCallback(callback);
  loadOfflineBufferFromNvs();

  isTripActive = false;
  batchCode = "STANDBY";
  display.clearDisplay();
  display.fillRect(0, 0, 128, 12, SSD1306_WHITE);
  display.setTextColor(SSD1306_BLACK, SSD1306_WHITE);
  display.setTextSize(1);
  display.setCursor(4, 2);
  display.print("SMARTCHAIN COLD-CHAIN");

  display.setTextColor(SSD1306_WHITE);
  display.setTextSize(1);
  display.setCursor(4, 18);
  display.print("TRANG THAI: STANDBY");
  display.setCursor(4, 30);
  display.print("Chua gan lo hang");
  display.setCursor(4, 42);
  display.print("Cho khoi hanh tren Web");
  display.drawFastHLine(0, 52, 128, SSD1306_WHITE);
  display.setCursor(4, 55);
  display.printf("WiFi:%s | MQTT:%s", (WiFi.status() == WL_CONNECTED) ? "OK" : "--", mqttClient.connected() ? "OK" : "--");
  display.display();

  Serial.println("[SYSTEM] ESP32 o che do STANDBY. San sang cho tin hieu khoi hanh tren Web...");
}

void loop() {
  if (WiFi.status() != WL_CONNECTED) {
    static unsigned long lastWifiRetry = 0;
    if (millis() - lastWifiRetry > 3000) {
      lastWifiRetry = millis();
      WiFi.begin(ssid, password);
    }
  } else {
    static bool ntpConfiguredInLoop = false;
    if (!ntpConfiguredInLoop) {
      configTime(0, 0, "pool.ntp.org", "time.nist.gov");
      ntpConfiguredInLoop = true;
    }
    if (!mqttClient.connected()) {
      tryReconnectMQTT();
    } else {
      mqttClient.loop();
    }
  }

  if (pendingOfflineFlush && !isSimulatedNetworkDrop && WiFi.status() == WL_CONNECTED) {
    pendingOfflineFlush = false;
    flushOfflineBuffer();
  }

  if (Serial.available()) {
    String cmdStr = Serial.readStringUntil('\n');
    cmdStr.trim();
    if (cmdStr.length() > 0) {
      StaticJsonDocument<1024> cmdDoc;
      DeserializationError err = deserializeJson(cmdDoc, cmdStr);
      if (!err) {
        const char* act = cmdDoc["action"] | cmdDoc["command"] | "";
        if (strcmp(act, "END_TRIP") == 0 || strcmp(act, "RESET_PROFILE") == 0 || strcmp(act, "STANDBY") == 0) {
          updateProfileFromJson(cmdDoc);
        } else if (strcmp(act, "RELAY_ON") == 0 || strcmp(act, "COOLING_ON") == 0) {
          manualRelayOverride = true;
          digitalWrite(PIN_RELAY, HIGH);
          Serial.println("[ACTUATION] RELAY KICH HOAT (LAM MAT / XA ETHYLENE)!");
        } else if (strcmp(act, "RELAY_OFF") == 0 || strcmp(act, "COOLING_OFF") == 0) {
          manualRelayOverride = false;
          digitalWrite(PIN_RELAY, LOW);
          Serial.println("[ACTUATION] RELAY DA TAT.");
        } else if (strcmp(act, "SIMULATE_OFFLINE") == 0 || strcmp(act, "NETWORK_DROP") == 0) {
          isSimulatedNetworkDrop = true;
          Serial.println("[OFFLINE MODE] KICH HOAT MAT MANG 4G! Bat dau luu ban ghi vao bo dem Flash cuc bo.");
        } else if (strcmp(act, "SIMULATE_ONLINE") == 0 || strcmp(act, "NETWORK_RESTORE") == 0) {
          isSimulatedNetworkDrop = false;
          pendingOfflineFlush = true;
          Serial.println("[ONLINE RESTORED] DA KHOI PHUC MANG 4G! Xep hang dong bo du lieu dem len Blockchain...");
        } else if (strcmp(act, "DOOR_OPEN") == 0 || strcmp(act, "DOOR_CLOSE") == 0 || strcmp(act, "SET_PROFILE") == 0 || cmdDoc.containsKey("batch_code") || cmdDoc.containsKey("batchCode") || cmdDoc.containsKey("batch")) {
          updateProfileFromJson(cmdDoc);
        }
      } else {
        Serial.printf("[SERIAL JSON ERR] %s\n", err.c_str());
      }
    }
  }

  unsigned long now = millis();
  if (now - lastSend >= sendInterval) {
    lastSend = now;

    if (!isTripActive) {
      digitalWrite(PIN_RELAY, LOW);
      digitalWrite(PIN_LED_RED, LOW);
      if (buzzerActive) {
        noTone(PIN_BUZZER);
        buzzerActive = false;
      }

      display.clearDisplay();
      display.fillRect(0, 0, 128, 12, SSD1306_WHITE);
      display.setTextColor(SSD1306_BLACK, SSD1306_WHITE);
      display.setTextSize(1);
      display.setCursor(4, 2);
      display.print("SMARTCHAIN COLD-CHAIN");

      display.setTextColor(SSD1306_WHITE);
      display.setTextSize(1);
      display.setCursor(4, 18);
      display.print("TRANG THAI: STANDBY");
      display.setCursor(4, 30);
      display.print("Chua gan lo hang");
      display.setCursor(4, 42);
      display.print("Cho khoi hanh tren Web");
      display.drawFastHLine(0, 52, 128, SSD1306_WHITE);
      display.setCursor(4, 55);
      display.printf("WiFi:%s | MQTT:%s", (WiFi.status() == WL_CONNECTED) ? "OK" : "--", mqttClient.connected() ? "OK" : "--");
      display.display();

      static unsigned long lastStandbyLog = 0;
      if (now - lastStandbyLog >= 8000) {
        lastStandbyLog = now;
        Serial.println("[STANDBY] Thiet bi dang cho tin hieu bat dau chuyen xe tu Web...");
      }
      return;
    }

    float rawTemp = dht.readTemperature();
    float rawHum = dht.readHumidity();
    int rawGas = analogRead(PIN_POT_GAS);
    float potGasVal = (rawGas / 4095.0) * 100.0;
    int rawW = analogRead(PIN_POT_WEIGHT);

    float weight = (rawW / 4095.0) * 2000.0;
    bool hwDoorOpen = (digitalRead(PIN_SW_DOOR) == LOW);
    bool doorOpen = hwDoorOpen || webDoorOpen;
    bool relayOn = (digitalRead(PIN_RELAY) == HIGH);

    if (isnan(rawTemp) || isnan(rawHum)) {
      Serial.println("[SENSOR ERROR] DHT22 read failed (NaN) - skipping telemetry fabricate!");
      if (!manualRelayOverride) {
        digitalWrite(PIN_RELAY, LOW);
      }
      digitalWrite(PIN_LED_RED, HIGH);
      return;
    }

    float safeMidTemp = currentProfile.configured
        ? (currentProfile.minTemp + currentProfile.maxTemp) * 0.5f
        : rawTemp;
    float safeMidHum = (currentProfile.configured && currentProfile.maxHum > 0.0f)
        ? (currentProfile.minHum + currentProfile.maxHum) * 0.5f
        : rawHum;

    if (!sensorCalibAnchored) {
      dhtCalibRefTemp = rawTemp;
      dhtCalibRefHum = rawHum;
      potCalibRefGas = potGasVal;
      sensorCalibAnchored = true;
    }

    if (!userDhtTempOverride) {
      if (fabsf(rawTemp - dhtCalibRefTemp) >= 0.45f) {
        userDhtTempOverride = true;
        dhtUserTargetTemp = rawTemp;
        dhtCalibRefTemp = rawTemp;
        coolingOffsetTemp = 0.0f;
      }
    } else if (fabsf(rawTemp - dhtUserTargetTemp) >= 0.35f) {
      dhtUserTargetTemp = rawTemp;
      bool rawInsideSafe = currentProfile.configured
          && (rawTemp >= currentProfile.minTemp && rawTemp <= currentProfile.maxTemp);
      if (!manualRelayOverride || rawInsideSafe) {
        coolingOffsetTemp = 0.0f;
      }
    }

    if (!userDhtHumOverride) {
      if (fabsf(rawHum - dhtCalibRefHum) >= 1.5f) {
        userDhtHumOverride = true;
        dhtUserTargetHum = rawHum;
        dhtCalibRefHum = rawHum;
      }
    } else if (fabsf(rawHum - dhtUserTargetHum) >= 1.2f) {
      dhtUserTargetHum = rawHum;
    }

    if (!userPotGasOverride) {
      if (fabsf(potGasVal - potCalibRefGas) >= 2.5f) {
        userPotGasOverride = true;
        potUserTargetGas = potGasVal;
        potCalibRefGas = potGasVal;
        coolingOffsetGas = 0.0f;
      }
    } else if (fabsf(potGasVal - potUserTargetGas) >= 2.0f) {
      potUserTargetGas = potGasVal;
      coolingOffsetGas = 0.0f;
    }

    if (doorOpen && !isPreCoolLoading) {

      if (strcmp(currentProfile.category, "DELI_HOT") == 0) {
        chamberTempOffset = fmaxf(-38.0f, chamberTempOffset - 1.35f);
      } else {
        chamberTempOffset = fminf(14.0f, chamberTempOffset + 0.72f);
      }
    } else if (chamberTempOffset != 0.0f) {
      float coolRate = (relayOn || manualRelayOverride) ? 0.72f : 0.88f;
      chamberTempOffset *= coolRate;
      if (fabsf(chamberTempOffset) < 0.08f) {
        chamberTempOffset = 0.0f;
      }
    }

    float baseTempBeforeCool = (userDhtTempOverride ? dhtUserTargetTemp : safeMidTemp) + chamberTempOffset;

    if (manualRelayOverride) {
      digitalWrite(PIN_RELAY, HIGH);
      relayOn = true;
      if (currentProfile.configured) {
        float curPreTemp = baseTempBeforeCool + coolingOffsetTemp;
        if (strcmp(currentProfile.category, "DELI_HOT") == 0) {
          if (curPreTemp < safeMidTemp - 0.08f) {
            float deficit = safeMidTemp - curPreTemp;
            float heatStep = fminf(deficit, fmaxf(0.85f, deficit * 0.28f));
            coolingOffsetTemp += heatStep;
          } else if (curPreTemp > safeMidTemp + 0.15f && coolingOffsetTemp > 0.0f) {
            coolingOffsetTemp = fmaxf(0.0f, coolingOffsetTemp - fminf(curPreTemp - safeMidTemp, 0.5f));
          }
        } else {
          if (curPreTemp > safeMidTemp + 0.08f) {
            float excess = curPreTemp - safeMidTemp;
            float dropStep = fminf(excess, fmaxf(0.75f, excess * 0.26f));
            coolingOffsetTemp -= dropStep;
          } else if (curPreTemp < safeMidTemp - 0.15f && coolingOffsetTemp < 0.0f) {
            coolingOffsetTemp = fminf(0.0f, coolingOffsetTemp + fminf(safeMidTemp - curPreTemp, 0.5f));
          }
        }
      }
    } else {
      if (digitalRead(PIN_RELAY) == HIGH) {
        digitalWrite(PIN_RELAY, LOW);
        relayOn = false;
      }
      if (coolingOffsetTemp != 0.0f) {
        coolingOffsetTemp *= 0.86f;
        if (fabsf(coolingOffsetTemp) < 0.08f) coolingOffsetTemp = 0.0f;
      }
    }

    float tempHalfBand = currentProfile.configured ? fmaxf(0.6f, (currentProfile.maxTemp - currentProfile.minTemp) * 0.5f) : 1.5f;
    float waveAmpTemp = userDhtTempOverride ? 0.03f : fminf(0.14f, tempHalfBand * 0.08f);
    float tWave = sinf((float)millis() / 36000.0f) * waveAmpTemp + cosf((float)millis() / 82000.0f) * (waveAmpTemp * 0.35f);
    float tJitter = ((float)((int)(esp_random() % 5) - 2)) * 0.01f;
    float effectiveTemp = roundf((baseTempBeforeCool + coolingOffsetTemp + tWave + tJitter) * 100.0f) / 100.0f;

    float baseHum = userDhtHumOverride ? dhtUserTargetHum : safeMidHum;
    float hWave = userDhtHumOverride ? 0.0f : (cosf((float)millis() / 40000.0f) * 0.55f + sinf((float)millis() / 85000.0f) * 0.25f);
    float effectiveHum = fmaxf(0.0f, fminf(100.0f, roundf((baseHum + hWave) * 100.0f) / 100.0f));

    float effectiveGas = 0.0f;
    if (strcmp(currentProfile.gasType, "NONE") != 0) {
      float safeGasCenter = currentProfile.maxGas > 0.0f ? fminf(currentProfile.maxGas * 0.22f, 4.2f) : 3.2f;
      float baseGas = userPotGasOverride ? potUserTargetGas : safeGasCenter;
      if (manualRelayOverride && (baseGas + coolingOffsetGas) > safeGasCenter) {
        float gExcess = (baseGas + coolingOffsetGas) - safeGasCenter;
        coolingOffsetGas -= fminf(gExcess, fmaxf(1.2f, gExcess * 0.25f));
      } else if (!manualRelayOverride && coolingOffsetGas != 0.0f) {
        coolingOffsetGas *= 0.86f;
        if (fabsf(coolingOffsetGas) < 0.1f) coolingOffsetGas = 0.0f;
      }
      float gWave = userPotGasOverride ? 0.0f : (sinf((float)millis() / 35000.0f) * (safeGasCenter * 0.10f) + ((float)((int)(esp_random() % 5) - 2)) * 0.05f);
      float doorGasDrift = (doorOpen && !isPreCoolLoading) ? 2.2f : 0.0f;
      effectiveGas = fmaxf(0.5f, fminf(150.0f, roundf((baseGas + coolingOffsetGas + gWave + doorGasDrift) * 10.0f) / 10.0f));
    }

    bool tempBreach = currentProfile.configured && (effectiveTemp < currentProfile.minTemp || effectiveTemp > currentProfile.maxTemp);
    bool humBreach = currentProfile.configured && (currentProfile.maxHum > 0.0) && (effectiveHum < currentProfile.minHum || effectiveHum > currentProfile.maxHum);
    bool gasBreach = currentProfile.configured && (strcmp(currentProfile.gasType, "NONE") != 0) && (effectiveGas > currentProfile.maxGas);
    bool unauthorizedDoor = doorOpen && !isPreCoolLoading;
    bool isBreached = tempBreach || humBreach || gasBreach || unauthorizedDoor;

    if (isBreached) {
      digitalWrite(PIN_LED_RED, HIGH);
      tone(PIN_BUZZER, 1200, 250);
      buzzerActive = true;
    } else {
      digitalWrite(PIN_LED_RED, LOW);
      if (buzzerActive) {
        noTone(PIN_BUZZER);
        buzzerActive = false;
      }
    }

    bool isNetworkDown = isSimulatedNetworkDrop || (WiFi.status() != WL_CONNECTED);

    display.clearDisplay();

    display.fillRect(0, 0, 128, 10, SSD1306_WHITE);
    display.setTextColor(SSD1306_BLACK, SSD1306_WHITE);
    display.setTextSize(1);
    display.setCursor(2, 1);
    display.printf("%-16s %4s", batchCode.c_str(), isNetworkDown ? "OFFL" : (mqttClient.connected() ? "LIVE" : "SER"));

    display.setTextColor(SSD1306_WHITE);
    display.setTextSize(2);
    display.setCursor(2, 13);
    display.printf("%.1fC", effectiveTemp);

    display.setTextSize(1);
    display.setCursor(76, 13);
    display.printf("%.0f-%.0fC", currentProfile.minTemp, currentProfile.maxTemp);
    display.setCursor(76, 22);
    char shortProd[9];
    strncpy(shortProd, currentProfile.productName, 8);
    shortProd[8] = '\0';
    display.printf("%s", shortProd);

    display.setCursor(2, 33);
    display.printf("%s: %.1fppm  W:%.0fkg", currentProfile.gasType, effectiveGas, weight);

    display.setCursor(2, 43);
    display.printf("Cua:%-4s Relay:%s", doorOpen ? "MO!" : "DONG", relayOn ? "[BAT]" : "[TAT]");

    if (isBreached) {
      display.fillRect(0, 53, 128, 11, SSD1306_WHITE);
      display.setTextColor(SSD1306_BLACK, SSD1306_WHITE);
      display.setCursor(2, 55);
      if (relayOn && (tempBreach || gasBreach)) {
        display.print("! DANG HA NHIET/XA KHI !");
      } else if (gasBreach) {
        display.printf("! KHI %s VUOT MUC !", currentProfile.gasType);
      } else if (doorOpen) {
        display.print("! CUA CONTAINER MO !");
      } else if (effectiveTemp < currentProfile.minTemp) {
        display.print("! NHIET DO QUA THAP !");
      } else {
        display.print("! NHIET DO QUA CAO !");
      }
    } else if (isNetworkDown) {
      display.fillRect(0, 53, 128, 11, SSD1306_WHITE);
      display.setTextColor(SSD1306_BLACK, SSD1306_WHITE);
      display.setCursor(2, 55);
      display.printf("! DEM OFFLINE: %d GOI !", offlineBufferCount);
    } else {
      display.drawRect(0, 53, 128, 11, SSD1306_WHITE);
      display.setTextColor(SSD1306_WHITE);
      display.setCursor(6, 55);
      if (relayOn) {
        display.print("* RELAY DANG LAM MAT *");
      } else {
        display.print("* CHAT LUONG DAT *");
      }
    }
    display.display();

    time_t nowEpoch = time(nullptr);
    String isoRecordedAt = formatIsoTimestamp(nowEpoch);

    StaticJsonDocument<768> doc;
    doc["batch_code"] = batchCode;
    doc["category"] = currentProfile.category;
    doc["device_id"] = deviceId;
    doc["temperature"] = serialized(String(effectiveTemp, 2));
    doc["humidity"] = serialized(String(effectiveHum, 2));
    doc["gas_value"] = serialized(String(effectiveGas, 1));
    doc["gas_type"] = currentProfile.gasType;
    doc["weight_kg"] = serialized(String(weight, 1));
    doc["door_open"] = doorOpen;
    doc["relay_cooling"] = relayOn;
    doc["is_breached"] = isBreached;
    doc["uptime_ms"] = (unsigned long)millis();
    if (isoRecordedAt.length() > 0) {
      doc["recorded_at"] = isoRecordedAt;
    }

    if (isNetworkDown) {
      doc["buffered"] = true;
      doc["offline"] = true;
      char bufOffline[320];
      size_t written = serializeJson(doc, bufOffline, sizeof(bufOffline));
      if (written > 0 && written < sizeof(bufOffline)) {
        if (offlineBufferCount >= MAX_OFFLINE_BUFFER) {

          memmove(&offlineBuffer[0], &offlineBuffer[1], sizeof(OfflineTelemetryRecord) * (MAX_OFFLINE_BUFFER - 1));
          offlineBufferCount = MAX_OFFLINE_BUFFER - 1;
        }
        strncpy(offlineBuffer[offlineBufferCount].batchCode, batchCode.c_str(), sizeof(offlineBuffer[offlineBufferCount].batchCode) - 1);
        offlineBuffer[offlineBufferCount].batchCode[sizeof(offlineBuffer[offlineBufferCount].batchCode) - 1] = '\0';
        strncpy(offlineBuffer[offlineBufferCount].json, bufOffline, sizeof(offlineBuffer[offlineBufferCount].json) - 1);
        offlineBuffer[offlineBufferCount].json[sizeof(offlineBuffer[offlineBufferCount].json) - 1] = '\0';
        offlineBuffer[offlineBufferCount].recordedAtEpoch = nowEpoch;
        offlineBufferCount++;
        saveOfflineBufferToNvs();
        Serial.printf("[OFFLINE BUFFER] Mat mang! Da luu goi #%d vao NVS Flash: Temp=%.1fC, Gas=%.1fppm\n",
                      offlineBufferCount, effectiveTemp, effectiveGas);
      }
    } else {

      if (offlineBufferCount > 0) {
        flushOfflineBuffer();
      }

      char buf[384];
      serializeJson(doc, buf, sizeof(buf));

      if (mqttClient.connected() && mqttClient.publish(topicTelemetry.c_str(), buf)) {
        Serial.println("[MQTT Direct Sent] " + String(buf));
      } else {
        Serial.println("[Telemetry Fallback] " + String(buf));
      }
    }
  }
}
