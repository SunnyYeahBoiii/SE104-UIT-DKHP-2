# 0021. Đóng đủ học phí học kỳ trong một lần

Sau khi chốt phiếu và có bảng phí, sinh viên đóng toàn bộ số tiền còn phải đóng của học kỳ trong một lần. Tại quầy và khi tạo mã QR, số tiền thu bằng số tiền còn phải đóng. Sinh viên không được chọn chia nhỏ khoản thu.

Tại quầy, hệ thống tự điền số tiền còn phải đóng và không cho thu số tiền khác. API tính lại công nợ trong cùng transaction ngay trước khi lập phiếu; nếu số tiền đã thay đổi hoặc học kỳ đã đủ, từ chối giao dịch để cán bộ tải lại thông tin.

Quyết định này thay thế đề xuất cho sinh viên chủ động chia nhỏ học phí trong biên bản họp. So với QĐ6 ở mục 1.13 của đề gốc, quy trình thu thông thường yêu cầu đóng đủ một lần, nhưng một phiếu đăng ký vẫn có thể có nhiều phiếu thu khi sinh viên chuyển thiếu.

## Chuyển khoản sai số tiền

Khi đã mở thanh toán và giao dịch khớp sinh viên, học kỳ, hệ thống ghi nhận đúng số tiền thực nhận và lập phiếu thu theo [ADR-0011](./0011-sepay-voi-ma-thanh-toan-tat-dinh.md). Nếu chuyển thiếu, sinh viên còn nợ và được đóng bổ sung toàn bộ phần thiếu. Mã QR tiếp theo ghi số tiền còn lại. Nếu chuyển thừa, phần vượt trở thành số dư có để tự trừ vào học kỳ sau.
