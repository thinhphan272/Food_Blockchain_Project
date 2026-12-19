# HƯỚNG DẪN KHỞI CHẠY TOÀN BỘ HỆ THỐNG SMARTCHAIN (QUICKSTART GUIDE)
## DỰ ÁN: HỆ THỐNG TRUY XUẤT NGUỒN GỐC THỰC PHẨM SIÊU THỊ ĐA NGÀNH HÀNG
### (BLOCKCHAIN + INTERNET OF THINGS + POLYGLOT NOSQL DATABASE)

> **Kho lưu trữ mã nguồn (GitHub Repo):** [https://github.com/thinhphan272/Food_Blockchain_Project.git](https://github.com/thinhphan272/Food_Blockchain_Project.git)  
> **Nhánh mã nguồn hoàn chỉnh mới nhất:** `feature/dual-qr-traceability-and-clean-architecture`  
> **Mục tiêu tài liệu:** Giúp bất kỳ thành viên nào trong nhóm hoặc người chấm điểm khi tải code từ GitHub về máy tính cá nhân đều có thể tự cài đặt, khởi chạy toàn bộ hệ thống lên và demo mượt mà từ A đến Z.

---

## 1. TỔNG QUAN KIẾN TRÚC & CÁC THÀNH PHẦN HỆ THỐNG

Hệ thống **SmartChain Supermarket Food Traceability** là sự kết hợp của 4 tầng công nghệ:
1. **Frontend (Giao diện Web PWA):** Viết bằng React 18, Vite, TailwindCSS (phong cách Momentum Warm Orange), Chart.js 2 trục tung vẽ sóng vi khí hậu thời gian thực, bản đồ số Leaflet GPS.
2. **Backend (Bộ điều khiển nghiệp vụ trung tâm):** Viết bằng Java 17/21 + Spring Boot 3.x, bảo mật Spring Security JWT Stateless, tích hợp Sổ cái Blockchain Merkle Tree & ECDSA (secp256r1).
3. **Cơ sở dữ liệu Đa mô hình (Polyglot NoSQL):**
   - **MongoDB (Bắt buộc / Cục bộ port 27017):** Lưu trữ hồ sơ Lô hàng đa hình (Schemaless) và Sổ cái khối Blockchain.
   - **MySQL, Redis, Cassandra, Neo4j:** Đã tích hợp sẵn cơ chế **Polyglot Hybrid Fallback** (H2 In-Memory, bộ đệm RAM phân vùng và đồ thị nội bộ) nên **máy tính vẫn chạy mượt mà ngay cả khi không bật Docker nặng**!
4. **Phần cứng IoT & Cầu nối mạng (Wokwi & Cloudflare):**
   - Mô phỏng vi điều khiển ESP32, cảm biến nhiệt ẩm DHT22, biến trở đo khí sinh học MQ, cảm biến trọng tải Loadcell, Rơ-le làm mát và màn hình OLED.
   - Cầu nối Serial Wokwi RFC2217 (`127.0.0.1:4000`) sang HiveMQ Public Broker (`broker.hivemq.com:1883`).
   - Watchdog Cloudflare Tunnel tự động phát hiện IP Wi-Fi để điện thoại Smartphone có thể quét mã QR tra cứu trực tiếp.

---

## 2. YÊU CẦU CÀI ĐẶT MÔI TRƯỜNG (PREREQUISITES)

Trước khi khởi chạy, máy tính của bạn cần có các phần mềm sau:

| STT | Công cụ | Phiên bản khuyến nghị | Mục đích sử dụng | Lệnh kiểm tra |
| :---: | :--- | :--- | :--- | :--- |
| **1** | **Git** | 2.30+ | Clone mã nguồn từ GitHub | `git --version` |
| **2** | **Node.js & npm** | Node v18.x hoặc v20.x | Cài thư viện và chạy Frontend React | `node -v` && `npm -v` |
| **3** | **Java JDK** | JDK 17 hoặc 21 (LTS) | Biên dịch và chạy Backend Spring Boot | `java -version` |
| **4** | **Maven** | 3.8+ (hoặc dùng `mvnw`) | Quản lý gói thư viện Java | `mvn -v` |
| **5** | **Python** | 3.9+ | Chạy cầu nối Wokwi và Cloudflare | `python --version` |
| **6** | **MongoDB** | 6.0+ hoặc 7.0+ | CSDL lưu trữ lô hàng & Blockchain | Chạy service MongoDB port 27017 |
| **7** | **VSCode** *(Tùy chọn)* | Bản mới nhất | Mở code và chạy extension Wokwi Simulator | — |

---

## 3. HƯỚNG DẪN KHỞI CHẠY TỪNG BƯỚC (QUICKSTART)

### Bước 1: Tải mã nguồn từ GitHub về máy
Mở Terminal (Command Prompt / PowerShell / Git Bash) trên máy tính và chạy:
```bash
# 1. Clone repository về máy tính
git clone https://github.com/thinhphan272/Food_Blockchain_Project.git

# 2. Di chuyển vào thư mục dự án
cd Food_Blockchain_Project

# 3. Chuyển sang nhánh hoàn chỉnh nhất
git checkout feature/dual-qr-traceability-and-clean-architecture
```

---

### Bước 2: Cài đặt thư viện Frontend
Chạy lệnh sau để tải các package giao diện:
```bash
cd frontend
npm install
cd ..
```

---

### Bước 3: Khởi chạy Cơ sở dữ liệu (Database)
- **Cách đơn giản nhất (Khuyên dùng):** Chỉ cần bật ứng dụng **MongoDB Community Server** (Port mặc định `27017`) trên máy của bạn (nếu đã cài đặt, MongoDB thường chạy sẵn như 1 Windows Service ngầm).
- **Cách bật toàn bộ Docker NoSQL (Nếu máy cài Docker Desktop):**
  ```bash
  docker compose up -d
  ```

---

### Bước 4: Mở 4 Terminal để khởi chạy toàn bộ hệ sinh thái

Để hệ thống hoạt động đầy đủ tính năng nhất, hãy mở **4 cửa sổ Terminal riêng biệt** tại thư mục gốc `Food_Blockchain_Project`:

#### 🖥️ Terminal 1 — Khởi chạy Backend (Spring Boot 8080)
```bash
cd backend
mvn spring-boot:run
```
> **Dấu hiệu thành công:** Terminal hiển thị dòng:  
> `SMARTCHAIN POLYGLOT 5-DB ENGINE READY ON PORT 8080`  
> `Demo Accounts (Password: '123'): admin, farm_dalat, qc_gate, driver_01...`  
> Backend đã nạp sẵn **21 lô hàng mẫu** và kết nối thành công.

#### 🌐 Terminal 2 — Khởi chạy Frontend Web (React Vite 5173)
```bash
cd frontend
npm run dev
```
> **Dấu hiệu thành công:** Terminal hiển thị:  
> `➜ Local: http://localhost:5173/`  
> Mở trình duyệt truy cập: **`http://localhost:5173`** để vào web app.

#### 🔌 Terminal 3 — Khởi chạy Cầu nối Wokwi & MQTT Bridge (Cổng 4000)
```bash
python -u scripts/wokwi_serial_bridge.py
```
> **Dấu hiệu thành công:** Terminal hiển thị:  
> `Listening on Wokwi RFC2217: 127.0.0.1:4000`  
> `Connected to broker.hivemq.com:1883 (rc=0)`  
> Cầu nối này giúp dữ liệu từ vi mạch Wokwi bắn thẳng về Backend và MQTT HiveMQ.

#### 🚀 Terminal 4 — Khởi chạy Cloudflare Tunnel Watchdog (Để quét QR qua điện thoại)
```bash
python -u scripts/run_cloudflared.py
```
> **Dấu hiệu thành công:** Terminal tự động sinh ra đường dẫn Public HTTPS dạng:  
> `https://xxxxx.trycloudflare.com`  
> Dùng đường dẫn này để điện thoại di động (dù dùng 4G/5G ngoài mạng) có thể quét tem QR và tra cứu nguồn gốc.

---

### Bước 5: Bật mô phỏng vi mạch Wokwi (Nếu demo phần cứng IoT)
1. Cài đặt Extension **Wokwi Simulator** trên Visual Studio Code.
2. Mở file `firmware/diagram.json`.
3. Bấm tổ hợp phím **`Ctrl + Shift + P`** -> Chọn **`Wokwi: Start Simulator`** (hoặc bấm nút **Play ▶️**).
4. Mạch ESP32 sẽ nạp firmware, hiển thị màn hình OLED và gửi thông số cảm biến nhiệt độ, khí gas, tải trọng xe liên tục mỗi 3 giây về giao diện web.

---

## 4. DANH SÁCH TÀI KHOẢN DEMO ĐĂNG NHẬP

Tất cả các tài khoản demo đều sử dụng chung một mật khẩu duy nhất: **`123`**

| STT | Tên đăng nhập | Mật khẩu | Họ và tên | Vai trò (Role) | Chức năng phụ trách trên Web |
| :---: | :--- | :---: | :--- | :--- | :--- |
| **1** | **`admin`** | **`123`** | **Nguyễn Quản Trị** | `ADMIN` | Toàn quyền kiểm soát, Tổng quan, Phân quyền tài khoản, Giám sát 5 NoSQL, Phát lệnh thu hồi khẩn cấp. |
| **2** | **`farm_dalat`** | **`123`** | **Vũ Đình Trọng** | `PRODUCER` | Khai báo lô hàng VietGAP, đúc Genesis Block #0, in tem QR kép cho bao bì & thùng hàng. |
| **3** | **`driver_01`** | **`123`** | **Lê Hoàng Nam** | `LOGISTICS_DRIVER` | Tiếp nhận lô hàng, xe lạnh 49C-567.89, giám sát nhiệt độ và định vị GPS đường dài. |
| **4** | **`qc_gate`** | **`123`** | **Trần Minh Khoa** | `QC_INSPECTOR` | Trạm kiểm soát KCS cổng siêu thị, đối soát TTI vi khí hậu, ký số nghiệm thu hoặc từ chối thu hồi. |
| **5** | **`shelf_staff`** | **`123`** | **Đỗ Quốc Bảo** | `SHELF_OPERATOR` | Điều phối hạn dùng FEFO, quét tem nhập hàng lên quầy kệ mát siêu thị. |
| **6** | **`pos_01`** | **`123`** | **Nguyễn Mai Anh** | `CASHIER` | Quét tem mã thanh toán tại quầy thu ngân (tự động khóa các sản phẩm thuộc lô bị thu hồi). |
| **7** | **`customer`** | **`123`** | **Lê Minh Tuấn** | `CONSUMER` | Khách hàng tra cứu nguồn gốc nông trại, lịch sử hành trình và chứng chỉ an toàn. |

---

## 5. KỊCH BẢN THUYẾT TRÌNH DEMO TỐI ƯU (DÀNH CHO BÁO CÁO ĐỒ ÁN)

Để đạt điểm tối đa khi báo cáo với thầy cô, bạn hãy thực hiện theo 3 kịch bản demo sau:

### 🌟 Kịch bản 1: Lô hàng đạt chuẩn toàn vẹn (Farm-to-Fork)
1. Đăng nhập tài khoản `admin` -> Mở tab **Tổng Quan**.
2. Chọn lô hàng **`LOT-VEG-2026-001`** (Xà Lách Thuỷ Canh Đà Lạt).
3. Thuyết minh:
   - Sơ đồ chuỗi cung ứng Farm-to-Fork chuyển trạng thái hoàn thành từ Nông trại -> Xe lạnh -> Cổng QC -> Quầy kệ FEFO -> Thu ngân POS.
   - Biểu đồ kép 2 trục tung: Trục trái là Nhiệt độ bảo quản (°C), trục phải là Khí sinh học (ppm), có kèm đường ngưỡng an toàn Trần & Sàn.
   - Sổ cái Blockchain: 5 khối Block đã đúc với mã băm SHA-256 bất biến và chữ ký ECDSA.

### 🚨 Kịch bản 2: Lô hàng vi phạm chuỗi lạnh & Phát lệnh thu hồi khẩn cấp (Recall)
1. Trên tab **Tổng Quan**, bấm vào lô hàng **`LOT-DAIRY-2026-005`** (Sữa Tươi Thanh Trùng Đà Lạt Milk).
2. Thuyết minh các điểm nổi bật của hệ thống:
   - **Hồ sơ lý do phát lệnh thu hồi từ Cổng QC:** Hiển thị trực quan biên bản từ chối nghiệm thu do kiểm định viên *Trần Minh Khoa* lập vì phát hiện nhiệt độ vượt ngưỡng trên đèo Bảo Lộc.
   - **Biểu đồ giám sát suốt hành trình:** Dù lô hàng đã bị thu hồi nhưng hệ thống vẫn lưu trữ toàn bộ dữ liệu lịch sử nhiệt độ xe chạy trên đường, chứng minh tính minh bạch của IoT & Blockchain.
   - **Biển số xe vàng thương mại chuẩn Việt Nam:** Hiển thị biển số xe màu vàng `49C-112.33` có chữ `VIỆT NAM` và chấm đỏ sắc nét.
   - **Sơ đồ xử lý khẩn cấp:** Chặng 3 báo *Đã thu hồi*, Chặng 4 báo *Đình chỉ nhập kệ & Tem bị SEAL_VOID*, Chặng 5 báo *Khóa POS trên Redis Blacklist*.
   - **Nút đổi lô hàng nổi (`⇄ Đổi Lô Hàng`):** Ghim cố định ở góc phải dưới, giúp thao tác chuyển lô tức thì mà không cần cuộn trang lên đầu.

### 📱 Kịch bản 3: Quét mã QR bằng Smartphone thật
1. Vào tab **Cổng Tra Cứu** trên máy tính hoặc quét mã QR hiển thị ở góc trên màn hình.
2. Dùng camera điện thoại thông minh (iPhone hoặc Android) quét mã QR.
3. Trang web tra cứu nguồn gốc dành cho người tiêu dùng sẽ lập tức mở ra trên điện thoại, hiển thị đầy đủ thông tin nông trại, chứng nhận VietGAP/HACCP và nhật ký vi khí hậu.

---

## 6. BẢNG XỬ LÝ SỰ CỐ THƯỜNG GẶP (TROUBLESHOOTING)

| Vấn đề / Thông báo lỗi | Nguyên nhân | Cách khắc phục |
| :--- | :--- | :--- |
| `Port 8080 already in use` | Có tiến trình Java cũ đang chiếm cổng 8080 | Mở PowerShell gõ: `Get-Process -Id (Get-NetTCPConnection -LocalPort 8080).OwningProcess \| Stop-Process -Force` |
| `Port 5173 already in use` | Có tiến trình Vite cũ đang chạy | Mở PowerShell gõ: `Get-Process -Id (Get-NetTCPConnection -LocalPort 5173).OwningProcess \| Stop-Process -Force` |
| Màn hình trắng / Không tải được lô hàng | Trình duyệt lưu cache mã nguồn JavaScript cũ | Nhấn tổ hợp phím **`Ctrl + F5`** (hoặc `Shift + F5`) trên trình duyệt để làm mới bộ nhớ đệm |
| Lỗi kết nối HiveMQ Web Client timeout | Trang web demo công cộng dùng host cũ bị chặn | Vào `broker.hivemq.com` cổng **`8000`** (bỏ tick SSL) hoặc cổng **`8884`** (tick chọn SSL). *Lưu ý: Cầu nối nội bộ `127.0.0.1:4000` đã tự động xử lý nên không cần mở web HiveMQ*. |
| Điện thoại báo không truy cập được web | Link Cloudflare cũ bị hết hạn khi tắt máy | Mở lại Terminal 4 chạy `python scripts/run_cloudflared.py` để lấy link HTTPS mới nhất |

---

## 7. LIÊN HỆ HỖ TRỢ KỸ THUẬT

Nếu gặp bất kỳ khó khăn nào trong quá trình khởi chạy, các bạn thành viên vui lòng liên hệ ngay với Tech Lead:
- **Họ và tên:** Thịnh Phan
- **GitHub:** `@thinhphan272`
- **Email:** `phanthinh654@gmail.com`
- **Kho lưu trữ:** `https://github.com/thinhphan272/Food_Blockchain_Project.git`

*Chúc các bạn khởi chạy hệ thống thành công và có buổi báo cáo đồ án đạt kết quả cao nhất!* 🚀
