# 0035. Đóng lớp học phần thay cho xoá lớp

Phòng Đào tạo ngừng một lớp học phần bằng thao tác Đóng lớp. Bản ghi lớp được giữ lại với thời điểm đóng, không bị xoá, đúng tinh thần ADR-0033. Khi lớp đóng, hệ thống huỷ mọi dòng đăng ký còn hiệu lực của lớp, trả chỗ và ghi lý do trên phiếu của sinh viên. Lớp đã đóng không nhận đăng ký, không sửa được và không còn xuất hiện trong danh sách chọn lớp, lịch tổng hay cảnh báo trùng.

Đóng lớp LT thì đóng luôn các nhóm TH con đang mở. Đóng một nhóm TH chỉ đóng nhóm đó, lớp LT và các nhóm còn lại vẫn mở; sinh viên của nhóm mất cả dòng LT vì hai dòng phải đi cùng nhau, và có thể đăng ký lại với nhóm khác.

Lớp đóng được ở giai đoạn Chuẩn bị và Đăng ký, không đóng được từ khi giai đoạn Điều chỉnh bắt đầu, để sinh viên còn kịp chọn lớp khác. Quy định này mở rộng ADR-0027: lớp có thể đóng trong lúc Đăng ký và vì lý do khác ngoài sĩ số. Không có thao tác mở lại lớp; mã của lớp đã đóng không dùng lại trong cùng học kỳ.
