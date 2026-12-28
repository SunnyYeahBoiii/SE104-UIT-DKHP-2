# 0032. Phản hồi thành công và lỗi trên giao diện

Mọi thao tác ghi thành công trong web dùng Sonner màu xanh để xác nhận ngắn gọn. Lỗi mạng hoặc lỗi tạm thời dùng Sonner có hành động Thử lại, giữ dữ liệu người dùng đang nhập. Lỗi nhập liệu hoặc lỗi ràng buộc của từng trường hiển thị ngay trên form. Các lỗi nghiệp vụ, quyền, phiên đăng nhập hoặc import dùng hành động riêng phù hợp, thường là dialog, chuyển đăng nhập hoặc báo cáo lỗi. Các lỗi tải trang không có dữ liệu dùng trạng thái lỗi của trang.

Đăng ký học phần giữ quy tắc riêng của ADR-0029: thành công toàn bộ dùng Sonner, còn có lỗi dùng dialog liệt kê lỗi theo từng lớp.

Lỗi mạng hoặc lỗi tạm thời khi thu tại quầy dùng Sonner có hành động “Thử lại”. Form giữ nguyên dữ liệu và mã chống gửi trùng. Gửi lại cùng mã chỉ phát lại kết quả cũ hoặc tiếp tục xử lý yêu cầu chưa hoàn tất, không tạo phiếu thu thứ hai.

Import Excel kiểm tra toàn bộ file trước khi ghi. Nếu có lỗi, dialog liệt kê lỗi theo dòng, từ chối toàn bộ file, giữ file đang chọn và cho tải báo cáo lỗi. Không nhập một phần.

Khi phiên hết hạn, web chuyển về trang đăng nhập, giữ đường dẫn đang mở trong returnTo và hiển thị lý do phiên hết hạn. Sau khi đăng nhập lại, hệ thống chỉ quay về đường dẫn nếu vai trò hiện tại còn quyền; nếu không, chuyển tới trang chính của vai trò.

Khi người dùng đã đăng nhập nhưng truy cập URL hoặc gọi thao tác không thuộc vai trò hiện tại, web chuyển về trang chính của vai trò hiện tại thay vì hiển thị dialog hoặc cho retry. API vẫn trả 403 và không thực hiện thay đổi dữ liệu.

Lỗi máy chủ 500 ở thao tác đang mở chỉ hiện Sonner lỗi ngắn gọn và giữ nguyên trang cùng dữ liệu hiện tại. Không chuyển sang trang lỗi riêng và không tự retry thao tác ghi.

Lỗi nghiệp vụ do trạng thái hoặc dữ liệu hiện tại dùng dialog giải thích nguyên nhân và đưa ra hành động phù hợp, như Đóng, Xem học kỳ, Xem học phí hoặc mở lại form. Không dùng nút Thử lại nếu điều kiện nghiệp vụ chưa thay đổi.

Lỗi đăng nhập là lỗi của form, hiển thị ngay trên form và giữ mã tài khoản. Lỗi giới hạn thử hiển thị thời gian chờ; tài khoản cần đổi mật khẩu chuyển tới trang đổi mật khẩu.
