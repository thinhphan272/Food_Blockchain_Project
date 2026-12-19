# Hướng Dẫn Deploy & Thiết Lập CI/CD (SmartChain Food Blockchain)

Tài liệu hướng dẫn cấu hình **GitHub Actions + Ansible + Docker (Oracle Cloud ARM64)** cho Backend (`https://food-chain.duckdns.org`, port host `8082`) và **Cloudflare Pages** cho Frontend.

> **Phạm vi:**
> - **Backend + 6 dịch vụ Polyglot (MySQL, MongoDB, Redis, Cassandra, Neo4j, Mosquitto):** chạy trong Docker trên Oracle Cloud ARM64 tại `/opt/food-chain/backend`, chỉ mở `127.0.0.1:8082:8080` để tránh đụng cổng với LMS/Keycloak.
> - **Frontend (`frontend/`):** build bằng Vite và deploy lên Cloudflare Pages.
> - **Mobile (`mobile/`):** **không** có GitHub Action.
> - **Firmware (`firmware/`):** chạy mô phỏng Wokwi tại **máy local**, giao tiếp với Backend trên Oracle qua MQTT broker công cộng `broker.hivemq.com:1883`.

---

## 1. Cấu hình GitHub Repository Secrets

Vào repo trên GitHub → **Settings** → **Secrets and variables** → **Actions** → tab **Secrets** → **New repository secret** và thêm đầy đủ các secret sau:

| Tên Secret | Bắt buộc | Yêu cầu / Ràng buộc | Cách tạo / lấy giá trị |
| --- | :---: | --- | --- |
| `SSH_PRIVATE_KEY` | ✅ | Private key SSH đăng nhập user `ubuntu` trên Oracle server | Copy nguyên văn file private key dùng để SSH vào Oracle (bao gồm dòng `-----BEGIN...` và `-----END...`) |
| `GHCR_PAT` | ✅ | GitHub Personal Access Token (classic) có quyền `read:packages` | GitHub → Avatar → **Settings** → **Developer settings** → **Personal access tokens** → **Tokens (classic)** → tích `read:packages` (có thể dùng chung token từ repo LMS nếu còn hạn) |
| `FOOD_CHAIN_MYSQL_ROOT_PASSWORD` | ✅ | Tối thiểu **12 ký tự** | Sinh ngẫu nhiên: `openssl rand -base64 24` |
| `FOOD_CHAIN_MYSQL_PASSWORD` | ✅ | Tối thiểu **12 ký tự** | Sinh ngẫu nhiên (không chứa dấu `"` hoặc khoảng trắng) |
| `FOOD_CHAIN_MONGO_PASSWORD` | ✅ | Tối thiểu **12 ký tự** | Sinh ngẫu nhiên (`PolyglotDatabaseConfig` tự URL-encode ký tự đặc biệt) |
| `FOOD_CHAIN_REDIS_PASSWORD` | ✅ | Tối thiểu **12 ký tự** | Sinh ngẫu nhiên (tránh dấu `"` / `\`) |
| `FOOD_CHAIN_NEO4J_PASSWORD` | ✅ | Tối thiểu **12 ký tự** | Sinh ngẫu nhiên (tránh dấu `/` vì dùng trong `NEO4J_AUTH=user/pass`) |
| `FOOD_CHAIN_JWT_SECRET` | ✅ | Tối thiểu **32 ký tự** (≥ 256 bit cho HS256) | Sinh ngẫu nhiên: `openssl rand -base64 48` |
| `CLOUDFLARE_API_TOKEN` | ✅ | Token có quyền **Account → Cloudflare Pages → Edit** | Cloudflare Dashboard → **My Profile** → **API Tokens** → **Create Token** (có thể dùng chung từ LMS) |
| `CLOUDFLARE_ACCOUNT_ID` | ✅ | Account ID của Cloudflare | Cloudflare Dashboard → **Workers & Pages** → **Account ID** ở cột bên phải |

> **Lưu ý trên PowerShell (Windows)** nếu không có `openssl`, bạn có thể sinh mật khẩu mạnh (chỉ chữ và số, tránh ký tự đặc biệt gây lỗi shell/URI) bằng:
> ```powershell
> -join ((48..57 + 65..90 + 97..122) | Get-Random -Count 24 | ForEach-Object { [char]$_ })
> # Riêng JWT_SECRET (48 ký tự):
> -join ((48..57 + 65..90 + 97..122) | Get-Random -Count 48 | ForEach-Object { [char]$_ })
> ```

---

## 2. Cấu hình GitHub Repository Variables

Chuyển sang tab **Variables** (cạnh tab **Secrets**) → **New repository variable**:

| Tên Variable | Bắt buộc | Giá trị ví dụ | Ghi chú |
| --- | :---: | --- | --- |
| `SERVER_IP` | ✅ | `<IP-public-Oracle>` | IP public của Oracle server (giống LMS) |
| `API_DOMAIN` | ✅ | `food-chain.duckdns.org` | **Không** kèm `https://` và không có dấu `/` cuối. Workflow frontend tự ghép thành `https://${{ vars.API_DOMAIN }}/api/v1` |
| `CF_PAGES_PROJECT` | Tùy chọn | `food-chain` | Mặc định là `food-chain` nếu để trống |
| `VITE_GOOGLE_CLIENT_ID` | Tùy chọn | `xxxx.apps.googleusercontent.com` | Chỉ điền nếu dùng đăng nhập Google OAuth |
| `MQTT_BROKER_URL` | Tùy chọn | `tcp://broker.hivemq.com:1883` | Mặc định là `tcp://broker.hivemq.com:1883` |
| `FOOD_CHAIN_JWT_EXPIRATION_MS` | Tùy chọn | `86400000` | Thời hạn JWT (ms), mặc định 24 giờ |

---

## 3. Lưu ý Nginx trên Oracle (`server-bootstrap`)

Trong `server-bootstrap/bootstrap.yml`, bạn đã khai báo:

```yaml
- { domain: "food-chain.duckdns.org", port: 8082 }
```

Backend SmartChain sử dụng **SockJS / STOMP WebSocket** tại đường dẫn `/ws-smartchain` ngay trên cổng `8082` (không tách `ws_port` riêng như LMS). Hãy đảm bảo template Nginx trên server cho `food-chain.duckdns.org` có hỗ trợ WebSocket upgrade (hoặc thêm `location /ws-smartchain`):

```nginx
location /ws-smartchain {
    proxy_pass http://127.0.0.1:8082;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_read_timeout 86400s;
    proxy_send_timeout 86400s;
}
```

Và `location /` proxy về `http://127.0.0.1:8082` kèm `X-Forwarded-Proto $scheme`, `X-Forwarded-Host $host` (do `application.yml` đã bật `forward-headers-strategy: framework` để Swagger UI hoạt động đúng HTTPS).

> Nếu bạn dùng `google-oauth`, nhớ thêm domain Cloudflare Pages (ví dụ `https://food-chain.pages.dev`) vào **Authorized JavaScript origins** trên Google Cloud Console.

---

## 4. Chạy Firmware Wokwi tại máy local kết nối Backend Oracle

Vì `MQTT_BROKER_URL` trên Oracle mặc định là `tcp://broker.hivemq.com:1883`:

1. Mở `firmware/diagram.json` trong VS Code và bấm **Play**.
2. Chạy Serial-to-MQTT Bridge trên máy local:
   ```powershell
   & "C:\Users\ntai8\AppData\Local\Python\pythoncore-3.14-64\python.exe" -u scripts/wokwi_serial_bridge.py
   ```
3. Bridge đẩy telemetry lên `broker.hivemq.com:1883` (`smartchain/telemetry/<BATCH>`) và nhận lệnh downlink (`smartchain/device/#`) từ Backend Oracle theo thời gian thực.

---

## 5. Thứ tự Deploy lần đầu & Kiểm tra

1. Merge PR/nhánh hiện tại vào `main` (hoặc chạy thủ công qua tab **Actions** → **Run workflow**):
   - **Build & Push Backend Image** → tự động kích hoạt **Food Chain Backend → Oracle**.
   - **Food Chain Frontend → Cloudflare Pages** → tự build & đẩy lên Cloudflare Pages.
2. Lưu ý: nếu đây là lần đầu chạy `docker compose` với 6 DBs trên Oracle (đặc biệt Cassandra + Neo4j + MySQL), hãy đảm bảo server còn tối thiểu **~4.5 GB RAM** trống (hoặc có swap).
3. Kiểm tra sau khi deploy xong:
   - Health check (phải trả về `status: "UP"` và cả 5 cờ `*Live: true`):
     https://food-chain.duckdns.org/api/v1/system/health
   - Swagger UI:
     https://food-chain.duckdns.org/swagger-ui/index.html
   - Frontend: mở URL `*.pages.dev` trả về từ log của workflow **Food Chain Frontend → Cloudflare Pages**.
   - Backup tự động: Ansible tạo cron job `food-chain-db-backup` chạy lúc **03:00 sáng** hằng ngày (MySQL + MongoDB → `/opt/backups/food-chain-*`, giữ 7 ngày).
