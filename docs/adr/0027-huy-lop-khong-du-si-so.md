# 0027. Hủy lớp không đủ sĩ số giữa Đăng ký và Điều chỉnh

> Thao tác hủy lớp được hiện thực bằng Đóng lớp và mở rộng ở ADR-0035: đóng được từ giai đoạn Chuẩn bị đến trước khi Điều chỉnh bắt đầu.

Sau khi kết thúc giai đoạn Đăng ký đầu, Phòng Đào tạo rà soát sĩ số và được hủy các lớp không đủ sinh viên trước khi mở giai đoạn Điều chỉnh. Hệ thống tự chuyển mọi dòng đăng ký của lớp sang trạng thái CANCELLED, hủy nhóm LT–TH liên quan theo quy tắc hai chiều, trả chỗ và ghi lý do hủy.

Mỗi cụm LT–TH có một sĩ số tối thiểu do Phòng Đào tạo cấu hình trước khi mở đăng ký. Cụm gồm lớp LT và các nhóm TH con của cùng lớp. Hệ thống đếm sinh viên trong cụm theo hồ sơ, không cộng trùng một sinh viên đã đăng ký cả LT và TH, rồi đánh dấu cụm dưới ngưỡng để Phòng Đào tạo xác nhận hủy. Ngưỡng không tự động hủy lớp.

Lớp không bị hủy sau khi giai đoạn Điều chỉnh bắt đầu hoặc sau khi phiếu được chốt. Lớp bị hủy không tạo lần học. Nếu lớp có phụ thu học phí đã ghi nhận trong phiên bản cũ, hệ thống ghi dòng đảo tương ứng.
