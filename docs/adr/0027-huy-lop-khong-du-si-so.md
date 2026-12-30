# 0027. Hủy lớp không đủ sĩ số giữa Đăng ký và Điều chỉnh

> Thao tác hủy lớp được hiện thực bằng Đóng lớp và mở rộng ở ADR-0035: đóng được từ giai đoạn Chuẩn bị đến trước khi Điều chỉnh bắt đầu.

Sau khi kết thúc giai đoạn Đăng ký đầu, Phòng Đào tạo rà soát sĩ số và được hủy các lớp không đủ sinh viên trước khi mở giai đoạn Điều chỉnh. Hệ thống tự chuyển mọi dòng đăng ký của lớp sang trạng thái CANCELLED, hủy nhóm LT–TH liên quan theo quy tắc hai chiều, trả chỗ và ghi lý do hủy.

Mỗi cụm LT–TH có một sĩ số tối thiểu do Phòng Đào tạo cấu hình trước khi mở đăng ký. Cụm gồm lớp LT và các nhóm TH con của cùng lớp. Hệ thống đếm sinh viên trong cụm theo hồ sơ, không cộng trùng một sinh viên đã đăng ký cả LT và TH, rồi đánh dấu cụm dưới ngưỡng để Phòng Đào tạo xác nhận hủy. Ngưỡng không tự động hủy lớp.

Lớp không bị hủy sau khi giai đoạn Điều chỉnh bắt đầu hoặc sau khi phiếu được chốt. Lớp bị hủy không tạo lần học. Nếu lớp có phụ thu học phí đã ghi nhận trong phiên bản cũ, hệ thống ghi dòng đảo tương ứng.

## Cách triển khai

- Ngưỡng là cột `min_enrollment` trên hàng gốc của cụm (lớp LT, hoặc lớp không có nhóm TH); ràng buộc CHECK không cho đặt ở nhóm TH. Chỉ sửa ở giai đoạn Chuẩn bị. Để trống nghĩa là chưa đặt: cụm không bị đánh dấu và không hủy được.
- Khoảng được hủy là từ mốc kết thúc Đăng ký đến trước mốc bắt đầu Điều chỉnh. Hệ thống xét theo mốc thời gian, không chờ job chuyển giai đoạn; giai đoạn đã lưu mà qua Đăng ký thì luôn đóng.
- Hủy cụm là đóng mọi lớp còn mở của cụm trong một giao dịch, dùng chung đường hủy dòng đăng ký với Đóng lớp (ADR-0035): khóa học kỳ, phiếu, sinh viên rồi lớp theo thứ tự của ADR-0005, nên trả chỗ và dòng đảo phụ thu giống khi sinh viên tự hủy. Một dòng lỗi thì cả cụm giữ nguyên.
- Lớp không bị xóa (ADR-0033): hàng lớp nhận `closed_at` như mọi lớp đã đóng, kèm `cancellation_reason`; không có trạng thái hủy riêng. Nhóm TH đã đóng riêng trước đó giữ nguyên thời điểm đóng. Lớp đã đóng biến khỏi danh sách đăng ký, không tính vào cảnh báo trùng lịch và số liệu tổng quan, và không có thao tác mở lại.
- Nhật ký kiểm toán `section.cancel_cluster` giữ lý do, ngưỡng, số sinh viên, các lớp và các dòng đăng ký bị hủy.
