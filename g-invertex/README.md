# G-InverTeX v15.3 — Bản deploy Vercel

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
