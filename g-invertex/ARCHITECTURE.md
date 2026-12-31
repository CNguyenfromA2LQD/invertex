# Kiến trúc mã G-InverTeX (từ v16)

## Tóm tắt

- Mã nằm trong `src/`, mỗi file là một **ES module**: muốn dùng gì của file khác thì `import`, muốn cho file khác dùng thì `export`. Không còn biến toàn cục dùng chung ngầm.
- `src/main.js` là điểm vào duy nhất. Khi nạp, module **chỉ khai báo** (hàm, hằng, lớp). Mọi việc có tác dụng phụ — gắn sự kiện, đọc DOM, đọc localStorage — nằm trong `export function __init()` của module, và `main.js` gọi các `__init` theo **một thứ tự cố định** (danh sách `modules`). Thứ tự import vì thế không ảnh hưởng hành vi.
- Lõi hình học (`src/core/`) không import gì từ tầng vẽ hay giao diện.

## Thư mục

| Thư mục | Nội dung |
| --- | --- |
| `app/` | Khung chung: `context.js` (canvas, ctx, engine, camera, scheduler), `ui-state.js` (trạng thái giao diện), `state.js` (vài biến nhiều module cùng gán), `events.js` (bus sự kiện), `keyboard.js` (bộ điều phối phím), `dom.js` (escapeHtml, safeColor, sanitizeLabel) |
| `core/` | `config.js` (phiên bản, Google Client ID), `math.js` (nhân toán), `expr-parser.js` (biểu thức AB.AC, góc…), `engine.js` (DAG, Undo/Redo, `mutate`) |
| `render/` | Camera và bộ hẹn vẽ, vẽ canvas, trục Oxy, lớp phủ (chọn vùng, đo), dò trúng và bắt dính |
| `tools/` | Công cụ dựng hình và tương tác chuột/cảm ứng, biến hình, quỹ tích, macro, so sánh, hộp thoại biểu thức, mẫu hình |
| `annotations/` | Bút nháp, tẩy, ảnh đề bài, khung chữ/LaTeX nổi |
| `export/` | Xuất SVG / TikZ / Asymptote, hộp thoại chung `openModal` |
| `studio/` | Trình soạn LaTeX/PDF |
| `storage/` | Trạng thái dự án, IndexedDB, tự lưu, Google Drive, đồng bộ, danh sách bài |
| `account/` | Vai trò ADMIN/PRO, sao lưu theo tài khoản |
| `ui/` | `tool-panel.js` (điều hướng, bảng công cụ, bảng Cài đặt), `toolbox.js` (ẩn/ghim/thứ tự công cụ, thanh nhanh), `icons.js`, `controls.js`, phím tắt, giao diện tối, cửa sổ kéo được… |

## Quy ước bắt buộc

1. **Sửa dữ liệu bài qua engine.** Thay đổi kiểu nét, tham số, ghi chú, hệ Oxy… bọc trong `engine.mutate(key, () => { … })`. Hàm này tự lưu một bước Undo. Truyền `key` giống nhau cho các lần sửa liên tiếp (kéo thanh trượt, kéo thả) để gộp thành một bước; truyền `null` cho thao tác bấm một lần. Thêm/xoá đối tượng dùng `engine.addNode` / `engine.deleteNode` (đã tự lưu Undo).
2. **Dữ liệu mới của bài phải vào Undo.** Nếu thêm một loại dữ liệu lưu cùng bài, đăng ký nó bằng `registerDocumentPart(name, { capture, restore })` (xem `annotations/overlay-cards.js`, `ui/theme-mod.js`).
3. **Không bọc lại hàm của module khác.** Cần phản ứng khi một việc xảy ra thì nghe sự kiện: `onEvent('tool:changed' | 'project:dirty' | 'doc:changed' | 'frame:rendered' | 'node:created', fn)`. Cần sự kiện mới thì thêm `emit(...)` ở nơi phát và ghi vào đầu `app/events.js`.
4. **Phím tắt đăng ký qua `onKey(name, fn, { capture })`** trong `app/keyboard.js`. ESLint chặn `window.addEventListener('keydown', …)`. Xem thứ tự xử lý: `__gx.listKeyHandlers()` trong console.
5. **Không ghép chuỗi người dùng nhập vào HTML.** Dùng `textContent`, hoặc `escapeHtml()` từ `app/dom.js`. Dữ liệu đọc từ file/Drive đi qua `sanitizeLabel` / `safeColor` khi nạp.
6. **Không thêm trạng thái dùng chung kiểu biến rời.** Trạng thái giao diện vào `uiState`; trạng thái nhiều module cùng gán vào `state` (kèm chú thích ai khởi tạo).
7. **Số phiên bản chỉ ở `core/config.js` (`APP_VERSION`).** Mỗi bản phát hành ghi một mục vào CHANGELOG.md.
8. **Sửa lỗi kèm kiểm thử.** Thêm một test trong `tests/` tái hiện lỗi: đỏ trước khi sửa, xanh sau khi sửa.

## Giao diện

- `styles.css` chia 5 mục: biến, khung trang, vùng vẽ, thành phần dùng chung, nội dung. Đổi màu / cỡ chữ / bo góc thì sửa **biến** ở mục 1; Sáng và Tối chỉ khác nhau ở khối biến.
- Điện thoại có giao diện riêng: một thanh ngang (`ui/phone-bar.js`), mỗi nút là một nhóm công cụ. Khay xổ ra chính là `#sidebar` của máy tính ở chế độ `.solo`, menu chính là `.topbar` + `.rail`; vì vậy thêm công cụ hay mục menu chỉ cần sửa một nơi.
- Điều kiện dùng giao diện điện thoại nằm ở **hai chỗ phải giống nhau**: `PHONE_QUERY` trong `app/viewport.js` và khối `ĐIỆN THOẠI` trong `styles.css`. Trong JS luôn hỏi `isPhone()`, không so `window.innerWidth`.
- Thêm công cụ mới: thêm một nút `.tool-btn` trong `#toolCats` (index.html) và một icon cùng mã trong `ui/icons.js`. Kiểm thử `layout.spec.js` báo đỏ nếu thiếu icon hoặc tên.
- Icon chung nằm trong `<svg class="sprite">` ở index.html, gọi bằng `icon('tên')`. Không dùng emoji làm icon.

## Gỡ lỗi

`window.__gx.<tên>` tra trực tiếp mọi thứ được export (vd. `__gx.engine.nodes`, `__gx.uiState.tool`). Kiểm thử dùng đúng cửa này (`tests/helpers.js`).

## Việc còn lại (chưa làm)

- `tools/interaction.js` (~1.450 dòng) và `core/engine.js` (`evaluateNode` là một `switch` lớn) nên tách tiếp theo nhóm công cụ.
- Hộp thoại trong JS còn nhiều chỗ gán `style="…"` trực tiếp; nên chuyển dần sang class.
