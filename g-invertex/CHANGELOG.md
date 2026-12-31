# Nhật ký thay đổi

## 16.2.0 — 2026-12-31

Giao diện riêng cho điện thoại.

- Một thanh ngang duy nhất ở trên: Menu, Kéo, các nhóm công cụ (vuốt ngang), Tìm. Chạm một nhóm để xổ công cụ; chọn xong khay tự đóng. Bỏ thanh dưới và thanh nhanh trên điện thoại.
- Mỗi nhóm nhớ công cụ dùng gần nhất: chạm nhóm rồi vẽ ngay, không phải chọn lại.
- Hoàn tác / Làm lại / Về gốc ở góc dưới phải. Đối tượng, So sánh, Cài đặt và bảng tùy chỉnh đối tượng trượt lên từ đáy.
- Hỗ trợ xoay ngang; nút chạm từ 44px; hướng dẫn nhanh có nội dung riêng cho điện thoại.

## 16.1.0 — 2026-12-31

Thiết kế lại giao diện. Công cụ, phím tắt và định dạng file giữ nguyên.

### Bố cục
- Thanh điều hướng bên trái (Công cụ, Đối tượng, So sánh, Bài của tôi, Hướng dẫn, Cài đặt); trên điện thoại chuyển thành thanh dưới. Thay cho menu xổ ngang, dock và menu "Thêm" của điện thoại.
- Bảng công cụ có tên dưới mỗi icon, thu gọn theo nhóm, có ô tìm kiếm không cần dấu.
- Thanh nhanh nổi trên vùng vẽ, chứa công cụ đã ghim. Hoàn tác / Làm lại / Về gốc nằm ở góc phải vùng vẽ.
- Cài đặt dạng danh sách có công tắc. Tốc độ khung hình chuyển vào đây, bỏ thanh trạng thái.
- Bỏ lựa chọn "Giao diện Cũ / Mới".

### Hình thức
- Icon nét vẽ thống nhất thay emoji; màu nhấn xanh lá thông; giao diện tối màu than ánh xanh; nút Sáng/Tối trên thanh trên.
- Phần CSS khung trang viết lại từ đầu; `!important` từ 163 còn 14.

### Sửa lỗi
- Trên điện thoại, thanh trên không còn đè chữ; trình soạn LaTeX không còn tràn ngang.
- Công cụ đã ghim và thứ tự nhóm trước đây mất sau khi tải lại trang; nay được nhớ.
- Bảng tùy chỉnh đối tượng không còn tràn mép phải. Danh sách đối tượng ghi loại bằng tiếng Việt.
- Ảnh SVG xuất ra và ảnh thu nhỏ của bài không còn nền kem.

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
