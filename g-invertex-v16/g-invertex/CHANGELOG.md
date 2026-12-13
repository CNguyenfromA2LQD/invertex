# Nhật ký thay đổi

## 16.0.0 — 2026-12-12

Viết lại phần khung mã để sửa lỗi không còn kéo theo lỗi mới. Giao diện và định dạng file dự án giữ nguyên; bài đã lưu (máy, Drive, file sao lưu) mở được bình thường.

### Kiến trúc
- 9 file script toàn cục → 50 ES module trong `src/` theo thư mục chức năng; `main.js` khởi động theo thứ tự cố định. Xem ARCHITECTURE.md.
- `engine.mutate()`: một cửa duy nhất để sửa dữ liệu, tự lưu Undo và gộp các lần kéo liên tiếp.
- Undo/Redo chụp cả ghi chú trên hình (nét nháp, ảnh, khung chữ) và hệ Oxy qua `registerDocumentPart`.
- Bỏ hai chỗ bọc hàm (`setTool`, `markProjectDirty`) và vòng hỏi 200 ms, thay bằng bus sự kiện.
- Một bộ điều phối phím thay cho 7 bộ lắng nghe `keydown` rời rạc.
- Lõi hình học không còn phụ thuộc tầng vẽ/giao diện.
- Phiên bản ghi ở một chỗ, hiện trong Cài đặt và ghi vào file dự án.
- ESLint + 33 kiểm thử trình duyệt (Playwright) + GitHub Actions.

### Sửa lỗi
- Đổi màu / kiểu nét / độ dày / độ mờ / nhãn trong bảng tuỳ chỉnh rồi Ctrl+Z từng xoá luôn đối tượng; nay chỉ hoàn tác đúng thay đổi đó, kéo thanh trượt chỉ là một bước.
- Đổi màu, ẩn/hiện, kiểu nét trong danh sách đối tượng và đổi tên qua hộp thoại nay có Undo.
- Chỉ bấm chọn hay đổi công cụ từng đánh dấu bài "cần lưu" và hẹn tải lên Drive; nay chỉ khi nội dung bài thật sự đổi.
- Xoá, kéo, đổi cỡ, khoá ảnh và khung chữ nay hoàn tác được; thêm khung chữ rồi bấm Esc không để lại bước Undo rỗng.
- Nhãn, màu và biểu thức đọc từ file dự án / sao lưu được làm sạch và escape, chặn chèn mã HTML/JS.
- Xem trước macro có bước "tâm nội tiếp" gọi hàm không tồn tại (`incenterOf`), làm lỗi khung hình.
- Tẩy nét không còn gỡ bước Undo bằng cách sửa thẳng ngăn xếp.
