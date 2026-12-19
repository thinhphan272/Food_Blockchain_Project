# SmartChain Food Traceability Platform

Enterprise cold-chain food traceability, IoT telemetry monitoring, and immutable provenance platform combining an ESP32 edge node, MQTT streaming, polyglot persistence across five databases, cryptographic hash-chain ledger verification, and multi-role web/mobile portals.

## Live Demo & Demo Accounts

- **Web Portal (Cloudflare Pages):** https://food-chain.pages.dev/
- **API Documentation (Swagger UI):** https://food-chain.duckdns.org/swagger-ui/index.html

| Role | Username | Password | Description |
| :--- | :--- | :--- | :--- |
| `ADMIN` | `admin` | `123` | System administrator & cold-chain operations |
| `PRODUCER` | `farm_dalat` | `123` | Farm / supplier (Dalat Hasfarm) |
| `LOGISTICS_DRIVER` | `driver_01` | `123` | Refrigerated truck driver (`49C-567.89`) |
| `QC_INSPECTOR` | `qc_gate` | `123` | Quality control & receiving gate inspector |
| `SHELF_OPERATOR` | `shelf_staff` | `123` | Smart shelf FEFO operator |
| `CASHIER` | `pos_01` | `123` | Retail POS checkout cashier |
| `CONSUMER` | `customer` | `123` | Public consumer traceability portal |

> Additional seeded producer (`farm_mekong`, `farm_seafood`, ...), driver (`driver_02`–`driver_06`), and QC (`qc_tuduc`) accounts also use password `123`. See `DataInitializerService.java` for the full list.

## Overview

SmartChain tracks perishable agricultural, seafood, livestock, dairy, frozen, and hot-deli batches from origin harvest through refrigerated transport, quality control (QC) gate inspection, smart shelf FEFO placement, and retail point-of-sale checkout. Public consumers verify provenance and cold-chain integrity by scanning item-level or batch-level QR codes without authentication.

### Key Capabilities

- **End-to-End Cold-Chain Telemetry**: Real-time ingestion of temperature, humidity, ethanolic/ammonia spoilage gas PPM, refrigerated cargo door state, compressor relay status, and cargo weight from ESP32 nodes over MQTT (`eclipse-mosquitto`) and WebSocket/STOMP broadcasts.
- **Cryptographic Provenance Ledger**: Hash-linked SHA-256 chain blocks persisted in MongoDB recording every custody transition (`GENESIS`, transit pickup, arrival, door-tamper alerts, QC sign-off, shelf stocking, POS sale seal voiding, and recalls) with tamper verification.
- **5-Database Polyglot Persistence**:
  - **MySQL 8.0**: ACID relational entities (`User`, `Role`, `StorageProfile`, `OrderItem`), RBAC permissions, and dynamic food threshold templates.
  - **MongoDB 6.0**: Flexible batch documents, dual QR metadata (batch master QR + retail unit QR), and blockchain block ledger.
  - **Redis 7.0**: Low-latency storage threshold cache, distributed checkout locking (Redlock pattern), active trip state, and FEFO priority sorted sets.
  - **Apache Cassandra 4.1**: Time-series telemetry partitioning by batch ID for sustained high-frequency IoT storage and CSV audit export.
  - **Neo4j 5.15**: Supply-chain lineage graph mapping farms, vehicles, supermarkets, and batches for sub-second upstream/downstream impact tracing and emergency recall isolation.
- **Time-Temperature Indicator (TTI) Shelf-Life Estimation**: Server-side shelf-life degradation model recalculating remaining freshness hours based on excursion severity and door-open violations.
- **Role-Based Access Control (RBAC)**: Strict JWT stateless authentication and route guarding across seven operational roles.

## System Architecture

```mermaid
flowchart LR
    ESP32["ESP32 Cold-Chain Node (DHT22 / Gas / Door / Relay)"] -->|MQTT / Serial Bridge| MQTT["Eclipse Mosquitto 2.0"]
    MQTT -->|Telemetry Ingestion| API["Spring Boot 3.2 REST & STOMP API"]
    WEB["React 18 + Vite Web Portal"] <-->|HTTP/JSON & WebSocket| API
    MOB["Expo React Native Mobile App"] <-->|HTTP/JSON| API
    API -->|ACID Users & Profiles| MYSQL["MySQL 8.0"]
    API -->|Batches & Ledger Blocks| MONGO["MongoDB 6.0"]
    API -->|Cache / Redlock / FEFO| REDIS["Redis 7.0"]
    API -->|Time-Series Sensor Logs| CASS["Apache Cassandra 4.1"]
    API -->|Lineage & Recall Graph| NEO4J["Neo4j 5.15"]
```

## Polyglot Storage Mapping

| Engine | Version | Primary Responsibility | Container Port |
| :--- | :--- | :--- | :--- |
| MySQL | 8.0 | Users, RBAC roles, dynamic `StorageProfile` rules, retail `OrderItem` records | `3306` |
| MongoDB | 6.0 | Food batch master records, item QR mappings, hash-chain `BlockchainBlock` documents | `27017` |
| Redis | 7.0 | Distributed checkout locks, hot batch state cache, FEFO expiration priority queues | `6379` |
| Apache Cassandra | 4.1 | Partitioned time-series IoT readings (temperature, humidity, PPM gas, GPS track) | `9042` |
| Neo4j | 5.15 | Origin-to-retail provenance graph and instant recall impact traversal | `7474` / `7687` |
| Eclipse Mosquitto | 2.0 | Bidirectional MQTT telemetry ingestion and actuator control broker | `1883` / `9001` |

## Role-Based Access Control & Workflow

| Role Code | Operational Responsibility | Permitted Modules |
| :--- | :--- | :--- |
| `ADMIN` | System administration, user provisioning, password resets, dynamic threshold calibration, driver dispatch | All administrative and operational views |
| `PRODUCER` | Farm/plant batch creation, Genesis block minting, dual QR code generation, dispatch handoff | `Batches & Dual QR`, `Blockchain Traceability` |
| `LOGISTICS_DRIVER` | Trip acceptance/rejection, cargo door lock discipline, live cold-chain monitoring, delivery completion | `Cold Chain & IoT Live` |
| `QC_INSPECTOR` | Supervising arriving cold-chain shipments, auditing TTI freshness scores, approving or quarantining batches | `QC Gate & TTI Audit` |
| `SHELF_OPERATOR` | Placing QC-approved batches into smart display shelves ordered by FEFO remaining hours | `FEFO Shelf & POS` |
| `CASHIER` | Retail barcode/QR scanning, Redis Redlock concurrency check, seal voiding at POS checkout | `FEFO Shelf & POS` |
| `CONSUMER` | Public origin lookup and hash-chain audit without authentication | `/trace`, `Consumer Portal` |

## Repository Structure

```text
Food_Blockchain_Project/
├── .github/workflows/ci.yml        # Automated Maven test and Vite production build checks
├── backend/                        # Spring Boot 3.2 (Java 17) API, WebSocket, MQTT, and 5-DB services
├── docker/                         # Initialization scripts for MySQL, MongoDB, Cassandra, Mosquitto ACL
├── docs/images/                    # System verification screenshots
├── firmware/                       # PlatformIO ESP32 firmware for Wokwi and physical hardware
├── frontend/                       # React 18 + Tailwind CSS + Chart.js + Leaflet web application
├── mobile/                         # React Native (Expo) cross-platform companion app
├── scripts/                        # Serial telemetry bridge and Cloudflare tunnel launcher
├── docker-compose.yml              # Local multi-database infrastructure stack
├── .env.example                    # Root environment template for Docker and Backend
└── frontend/.env.example           # Vite client environment template
```

## Hardware Edge Specification (ESP32)

Configured in `firmware/src/main.cpp` for refrigerated container monitoring and secondary compressor actuation:

| Component | Signal Type | GPIO Pin | Function |
| :--- | :--- | :--- | :--- |
| DHT22 | Digital I/O | `GPIO 15` | Ambient and chilled chamber temperature / humidity sampling |
| MQ Gas Sensor / Potentiometer | Analog Input | `GPIO 34` | Volatile spoilage gas concentration measurement (PPM) |
| Load Cell / Weight Sensor | Analog Input | `GPIO 35` | Cargo weight monitoring for payload verification |
| Cargo Door Reed Switch | Digital Input | `GPIO 13` | Detects unauthorized door opening during transit |
| Status Indicators (Red / Green) | Digital Output | `GPIO 2` / `GPIO 4` | Local excursion alarm and safe-zone optical indicator |
| Piezo Alarm Buzzer | Digital Output | `GPIO 12` | Audible alert on sustained threshold breach or door tamper |
| Auxiliary Compressor Relay | Digital Output | `GPIO 14` | Manual or automatic secondary cooling activation |
| OLED Display (SSD1306 128x64) | I2C (`SDA`/`SCL`) | Default I2C | Live batch ID, setpoint range, temperature, and door status readout |

## Local Development Setup

### 1. Prerequisites

- Docker Desktop (running MySQL, MongoDB, Redis, Cassandra, Neo4j, and Mosquitto)
- JDK 17+ and Apache Maven
- Node.js 18+ and npm
- Python 3.10+ (for serial bridge and tunnel utilities)

### 2. Environment Configuration

Environment files containing credentials and secrets are excluded from version control (`.gitignore`). Configure your local environment from the provided templates before starting services:

1. **Root / Backend Environment (`.env`)**:
   ```bash
   cp .env.example .env
   ```
   Update `.env` with your database credentials, JWT signing key (`JWT_SECRET`), and optional Google OAuth client ID (`VITE_GOOGLE_CLIENT_ID`). Spring Boot reads these properties via `backend/src/main/resources/application.yml` and falls back to local Docker defaults if omitted.

2. **Frontend Client Environment (`frontend/.env`)**:
   ```bash
   cp frontend/.env.example frontend/.env
   ```
   Configure `VITE_API_BASE_URL` (for example `http://localhost:8080/api/v1`) and `VITE_GOOGLE_CLIENT_ID` for browser OAuth sign-in.

When sharing the project with collaborators, distribute `.env` (repository root) and `frontend/.env` via an encrypted private channel rather than committing them to Git.

### 3. Start Infrastructure and Applications

```bash
# Start all 6 Docker services
docker compose up -d

# Start Spring Boot backend (port 8080)
cd backend
./mvnw spring-boot:run

# Start React frontend (port 5173)
cd ../frontend
npm install
npm run dev
```

Open `http://localhost:5173/enterprise/login` for the enterprise gateway or `http://localhost:5173/trace` for public consumer verification.

### 4. Verification & Tests

```bash
# Backend integration & cryptographic test suite
cd backend
./mvnw clean test

# Frontend production bundle verification
cd ../frontend
npm run build
```

Continuous integration in `.github/workflows/ci.yml` executes both `mvn clean test -B` against live MySQL, MongoDB, and Redis containers and `npm run build` on every push and pull request targeting `main`.

## Visual Showcase

### Authentication Gateway & Consumer Portal

![Enterprise Login Gateway](docs/images/01-gateway-login.png)

![Consumer Traceability Showcase](docs/images/02-landing-showcase.png)

### Executive Overview & Batch QR Management

![Executive Overview Dashboard](docs/images/03-overview-dashboard.png)

![Dual QR Batch Registry](docs/images/04-batches-dual-qr.png)

### Live Cold-Chain Telemetry & Road Route Tracking

![Cold Chain Telemetry and Route Map](docs/images/05-iot-telemetry-map.png)

### QC Inspection & FEFO Retail Operations

![QC Gate Audit and TTI Analysis](docs/images/06-qc-audit-tti.png)

![FEFO Smart Shelf Queue and POS Checkout](docs/images/07-shelf-fefo-pos.png)

### Public Traceability, Account Governance & Polyglot Monitoring

![Consumer Public Traceability View](docs/images/09-public-trace.png)

![Admin User Provisioning](docs/images/08-user-management.png)

![5-Database Polyglot Monitor](docs/images/10-admin-nosql-monitor.png)
