# G-InverTeX v16.0

Dựng hình học Olympiad trên trình duyệt: nghịch đảo, đối cực, Miquel, Mixtilinear, quỹ tích…, xuất TikZ / Asymptote / SVG, soạn LaTeX/PDF, lưu trên máy và Google Drive.

Trang tĩnh, không cần bước build: Vercel phục vụ thẳng thư mục này.

## Chạy trên máy

```bash
python3 -m http.server 4173      # rồi mở http://localhost:4173
```

Mở trực tiếp file `index.html` (file://) không chạy được, vì trình duyệt chặn ES modules từ file.

## Kiểm tra trước khi gửi Pull Request

```bash
npm install                      # lần đầu
npx playwright install chromium  # lần đầu (máy đã có Chrome: đặt CHROME_PATH=/đường/dẫn/chrome)
npm run check                    # ESLint + toàn bộ kiểm thử trình duyệt
```

GitHub Actions chạy đúng lệnh này cho mỗi PR (`.github/workflows/ci.yml` ở gốc repo). PR đỏ thì không merge.

Cấu trúc mã và các quy ước bắt buộc: xem **ARCHITECTURE.md**. Lịch sử thay đổi: **CHANGELOG.md**.

## Deploy lên Vercel

Framework Preset = **Other**, Root Directory = `g-invertex`, để trống Build Command và Install Command (`vercel.json` đã đặt sẵn).

## Bật đăng nhập Google

Google Cloud Console → APIs & Services → Credentials → OAuth 2.0 Client ID mà `src/core/config.js` đang dùng → **Authorized JavaScript origins** → thêm `https://<tên-project>.vercel.app` (không có `/` ở cuối). Nếu OAuth consent screen đang ở chế độ Testing, thêm email người dùng vào Test users.

## Vai trò

ADMIN chỉ hiện cho Owner: email Google đã xác minh trùng `OWNER_EMAIL` trong `src/account/roles.js`. PRO cấp qua file `roles.json` (Owner dùng *Bảng điều khiển Owner* để tạo nội dung rồi commit). Đây là kiểm tra phía trình duyệt, không thay thế kiểm soát phía máy chủ.
