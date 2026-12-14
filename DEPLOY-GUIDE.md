# Hướng dẫn Deploy Xem Cùng (Không tốn băng thông video)

Kiến trúc 3 phần để xem phim thoải mái mà **không bị khoá băng thông 5 GB** như Render cũ:

1. **Cloudflare Workers (Free)**: Proxy toàn bộ video HLS (`.m3u8`, `.ts`, `.vtt`). Miễn phí 100.000 request/ngày, không giới hạn băng thông (egress).
2. **Backend Spring Boot (Koyeb / Hugging Face Spaces / Render tài khoản mới)**: Chỉ lo WebSocket đồng bộ phòng, chat, PIN, tìm kiếm phim (chỉ tốn vài KB/phút).
3. **Vercel (Free)**: Host giao diện Frontend React/Vite (100 GB băng thông/tháng).

---

## Phần 1: Tạo Cloudflare Worker (`xem-cung-hls`)

### Cách A — Làm trực tiếp trên web Cloudflare (dễ nhất, không cần gõ lệnh)
1. Đăng nhập [dash.cloudflare.com](https://dash.cloudflare.com/).
2. Ở menu trái, chọn **Compute (Workers) → Workers & Pages → Create → Create Worker**.
3. Đặt tên Worker là `xem-cung-hls` → bấm **Deploy**.
4. Bấm nút **Edit code** (góc trên bên phải).
5. Xoá toàn bộ code mẫu bên trái, copy toàn bộ nội dung file `D:\xem-cung\worker\src\index.js` dán vào.
6. Bấm **Deploy** (góc trên bên phải).
7. Copy URL của Worker vừa tạo (ví dụ: `https://xem-cung-hls.ten-cua-ban.workers.dev`).
   - Kiểm tra nhanh bằng cách mở URL đó trên trình duyệt: thấy `{"ok":true,"service":"xem-cung-hls-worker"}` là thành công!

### Cách B — Deploy bằng dòng lệnh trên máy
```powershell
cd D:\xem-cung\worker
npx wrangler login
npx wrangler deploy
```

---

## Phần 2: Deploy Backend Java

> **Lưu ý:** Không dùng lại workspace Render cũ đang bị `Suspended`. Bạn có thể chọn **Koyeb (Free)**, **Hugging Face Spaces (Docker Free)**, hoặc một **tài khoản Render mới**.

### Ví dụ với Koyeb (Free, không cần thẻ khi dùng gói Nano/Eco tuỳ thời điểm) hoặc Render tài khoản mới:
1. Tạo Web Service mới kết nối với GitHub repo: **`truongquangquoc2011/xem-cung`**, nhánh **`main`**.
2. Kiểu build / Runtime: **Docker** (dùng sẵn `Dockerfile` ở thư mục gốc của repo).
3. Port: **`8080`**.
4. Thêm **Environment Variables**:
   - `HLS_PROXY_URL` = URL Cloudflare Worker ở Phần 1 (ví dụ `https://xem-cung-hls.ten-cua-ban.workers.dev`)
   - `ALLOWED_ORIGINS` = `*` *(sau khi deploy xong Vercel ở Phần 3, bạn có thể đổi thành link Vercel thật, ví dụ `https://xem-cung.vercel.app`)*
5. Bấm **Deploy** và chờ build xong (~3–5 phút).
6. Copy URL Backend (ví dụ `https://xem-cung-api.onrender.com` hoặc `https://xxx.koyeb.app`).
   - Kiểm tra nhanh bằng cách mở `https://<URL-BACKEND>/api/time` thấy trả về thời gian của server là OK!

---

## Phần 3: Deploy Frontend lên Vercel

1. Đăng nhập [vercel.com](https://vercel.com/) → **Add New… → Project**.
2. Chọn repo **`truongquangquoc2011/xem-cung`** → bấm **Import**.
3. Ở mục **Root Directory**, bấm **Edit** và chọn thư mục **`frontend`**.
   - **Framework Preset**: tự động nhận là `Vite`.
   - **Build Command**: `npm run build`
   - **Output Directory**: `dist`
4. Mở mục **Environment Variables**, thêm **2 biến**:
   - `VITE_API_URL` = URL Backend ở Phần 2 (không có dấu `/` ở cuối)
   - `VITE_HLS_PROXY_URL` = URL Cloudflare Worker ở Phần 1 (không có dấu `/` ở cuối)
5. Bấm **Deploy** và chờ ~1 phút.
6. Mở link `.vercel.app` để sử dụng!

---

## Kiểm tra cuối cùng sau khi deploy xong
- Mở F12 → tab **Network** khi phát một bộ phim trong **Kho phim**:
  - Các request tìm kiếm, tạo phòng, WebSocket sẽ gọi về **URL Backend** (Phần 2).
  - Các request `.m3u8` / `/master` và `/seg` (video `.ts`) sẽ gọi về **URL Cloudflare Worker** (`*.workers.dev`) → Backend hoàn toàn không gánh băng thông video nữa!

## Bật đăng nhập trên web live

Đăng nhập tắt mặc định. Chỉ bật sau khi có PostgreSQL riêng cho xem-cung, không dùng cơ sở dữ liệu CRM.
Trên Render, đặt các biến sau trong **Environment** (chỉ điền giá trị thật trong dashboard):

- `APP_ACCOUNTS_PRODUCTION=true`
- `APP_ACCOUNTS_JDBC_URL=jdbc:postgresql://<host>:<port>/<database>?sslmode=verify-full`
- `APP_ACCOUNTS_JDBC_USERNAME` và `APP_ACCOUNTS_JDBC_PASSWORD`
- Cuối cùng đặt `APP_ACCOUNTS_ENABLED=true` khi đã xác nhận backend truy cập được PostgreSQL.

Dùng kết nối PostgreSQL trực tiếp hoặc pooler chế độ session của nhà cung cấp; không đưa mật khẩu vào JDBC URL hay Git.
Backend tạo schema riêng `xemcung_accounts`; schema này không được đưa vào danh sách API công khai.
Vercel root directory phải là `frontend`. Hàm `/api/account/[action]` chuyển tiếp tới
`VITE_API_URL`; có thể đặt `ACCOUNT_API_ORIGIN` nếu dùng URL backend riêng cho tài khoản.
Cookie đăng nhập là Secure/HttpOnly, chỉ qua HTTPS. Không đổi CORS để gửi cookie xuyên domain.
Kiểm tra trên bản live: tạo hai tài khoản thử riêng, xác nhận lưu phim và đăng nhập lại ở cửa sổ ẩn danh,
rồi kiểm tra dữ liệu không lẫn nhau và khách vẫn vào phòng qua link. Không chuyển file tài khoản thử dưới local lên production.
Nếu cần tắt: bỏ hoặc đặt `APP_ACCOUNTS_ENABLED=false` rồi deploy lại backend. Dữ liệu PostgreSQL không bị xóa.

## Đổi mật khẩu và email khôi phục

Đổi mật khẩu có sẵn khi tài khoản bật và yêu cầu mật khẩu hiện tại. Để dùng
quên mật khẩu, người dùng hiện tại phải đăng nhập, thêm email và xác minh email
trước. Liên kết không chứa mật khẩu, chỉ dùng một lần. Đổi/đặt lại mật khẩu sẽ
hủy các phiên cũ của tài khoản đó; dữ liệu phim không bị xóa.

Render: để bật gửi email ngoài production, dùng tên miền gửi đã xác minh
trong Resend và lưu các biến sau trong **Environment** (không đưa khóa vào Git):

- `APP_ACCOUNTS_MAIL_API_KEY`: khóa gửi email của Resend.
- `APP_ACCOUNTS_MAIL_FROM`: ví dụ `Xem Cùng <support@your-verified-domain.example>`.
- `APP_ACCOUNTS_PUBLIC_ORIGIN`: URL HTTPS của frontend, ví dụ `https://xem-cung.vercel.app`.

Không cần tạo dịch vụ Supabase khác. Giao diện tự ẩn phần email nếu backend
chưa có cấu hình gửi. Email thật không được gửi trong bản thử local: đặt
`APP_ACCOUNTS_LOCAL_OUTBOX` thành thư mục riêng và `APP_ACCOUNTS_PUBLIC_ORIGIN`
thành URL localhost của frontend. Backend sẽ ghi thư thử vào thư mục đó;
mở file `.txt` mới nhất và dán liên kết vào trình duyệt. Không chia sẻ hay commit
thư thử vì chúng chứa liên kết khôi phục dùng một lần. Outbox local bị bỏ qua
khi chạy ở chế độ production.

## Bản tải Xem Cùng Desktop

Bản web và bộ cài dùng chung mã frontend; deploy web không tự thay bộ cài.
Khi chuẩn bị phát hành desktop, cập nhật đồng nhất phiên bản trong
`desktop/package.json`, lockfile, `Cargo.toml` và `tauri.conf.json`.
Chạy workflow **Build & Release Desktop App** với tag cùng phiên bản tại
commit đã deploy, hoặc push tag tương ứng. Workflow chỉ phát hành sau khi
đã có đủ bộ cài Windows x64 và macOS. Trang tải đọc các tệp đã phát hành
thực sự, không hiển thị một bản mới khi vẫn chưa có bộ cài.

Từ desktop 3.2.0, app gọi API tài khoản của Xem Cùng qua kết nối HTTPS.
Dùng cùng tài khoản để xem thư viện, lịch sử và danh sách phòng như trên web.
Phiên của app tách biệt với trình duyệt và chỉ giữ trong lúc app đang mở,
không sao chép cookie hay mật khẩu giữa thiết bị.
