# G-InverTeX v15.4 — Bản deploy Vercel

## Cấu trúc thư mục (giữ nguyên, phân biệt chữ hoa/thường)
```
g-invertex/
├── vercel.json        Cấu hình Vercel (không build, chống cache)
├── index.html         Khung giao diện (nạp styles.css + 7 file JS)
├── styles.css         Toàn bộ CSS
├── privacy.html       Chính sách bảo mật (Google OAuth) → /privacy
└── js/
    ├── 01-config-math.js        Google Client ID, nhân Toán học, bộ phân tích biểu thức
    ├── 02-dag-engine.js         GeometryEngine (DAG), Undo/Redo
    ├── 03-renderer-canvas.js    Camera, Canvas Renderer, bắt dính
    ├── 04-tools-interaction.js  Công cụ, tương tác chuột/cảm ứng
    ├── 05-exporters-studio.js   SVG, Asymptote, TikZ, LaTeX/PDF Studio
    ├── 06-storage-drive.js      IndexedDB, Google Drive v3
    └── 07-features-ui.js        Quỹ tích, Macro, UI
```

## Deploy
**Cách 1 – Kéo thả / GitHub:** đẩy cả thư mục `g-invertex` lên một repo GitHub rồi Import trên vercel.com.
Ở bước cấu hình: Framework Preset = **Other**, Root Directory = thư mục chứa `vercel.json`, không điền Build Command.

**Cách 2 – CLI:**
```bash
npm i -g vercel
cd g-invertex
vercel --prod
```

## Sau khi deploy: bật đăng nhập Google
Google Cloud Console → APIs & Services → Credentials → OAuth 2.0 Client ID →
**Authorized JavaScript origins** → thêm `https://<tên-project>.vercel.app`.
Nếu đã cấu hình OAuth consent screen, thêm tên miền đó vào **Authorized domains**
và đổi link Privacy Policy thành `https://<tên-project>.vercel.app/privacy`.


## Có gì mới ở v15.4

- **Phím tắt** (giữ Ctrl, click đối tượng, bấm phím lệnh): Ctrl+H ẩn/hiện, Ctrl+M trung điểm, Ctrl+L nối 2 điểm, Ctrl+K đổi tên (hỗ trợ `A_1`), Ctrl+Shift+I giao điểm. Gán lại ở **Cài đặt → Phím tắt**.
- **Sao lưu theo tài khoản** (Cài đặt → Sao lưu, hoặc menu tài khoản): tự động mỗi 10 phút khi có thay đổi + nút "Sao lưu ngay", khôi phục trên thiết bị khác, xuất/nhập file JSON.
- **Vai trò**: huy hiệu ADMIN chỉ hiện cho Owner (email Google đã xác minh trùng `OWNER_EMAIL` trong `js/07-features-ui.js`). PRO cấp qua file `roles.json` (Owner dùng *Bảng điều khiển Owner* để tạo nội dung file rồi commit). Đây là cơ chế phía trình duyệt, không thay thế kiểm soát phía máy chủ.
- **Ảnh**: giới hạn lớn hơn nhiều, 4 tay nắm góc giữ tỉ lệ. **Tẩy nét** cho bút nháp (có vòng tròn con trỏ, Undo/Redo). **LaTeX nổi** bán trong suốt, xem trước trực tiếp, bấm đúp để sửa.
- **Ẩn/Hiện hình**: chọn đối tượng rồi bấm công cụ → ẩn ngay và ở lại chế độ Ẩn/Hiện (Esc để thoát).
- **Công cụ mới**: đường tròn Mixtilinear ngoài, điểm Feuerbach, đường tròn Apollonius (xuất TikZ/Asymptote chính xác).
- Sửa màu chữ/nền khi đổi Sáng/Tối trong Cài đặt.
- **Giao diện**: nền trắng, một bộ biến (token) cho màu / cỡ chữ (6 bậc `--fs-*`) / bo góc; Sáng–Tối chỉ khác nhau ở khối token đầu `styles.css`. Bảng tuỳ chỉnh đối tượng có thêm **độ dày nét** (cỡ điểm với điểm) và **độ mờ nét**, áp dụng cả khi xuất SVG, TikZ, Asymptote.
- **Hệ trục toạ độ Oxy**: Cài đặt → *Chọn gốc & Ox*: bấm một điểm làm gốc O, rồi bấm điểm P (Ox hướng theo OP, 1 đơn vị = OP) hoặc một đường (Ox song song với nó); Oy tự sinh. Khi Oxy bật, bấm vào đối tượng để xem toạ độ / phương trình trong hệ này.
