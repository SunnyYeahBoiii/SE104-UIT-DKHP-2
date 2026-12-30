# 0036. Tự ghi nhận chuyển khoản có mã, bỏ gán thủ công

Tiền chuyển khoản có mã thanh toán đúng được ghi thẳng vào tài khoản của sinh viên trong học kỳ ghi trên mã. Hạn đóng học phí và việc học kỳ đã chốt công nợ hay chưa không còn giữ giao dịch lại, vì tiền đã nằm trong tài khoản của trường. Phiếu thu lấy thời điểm giao dịch của ngân hàng, nên BM7 vẫn cho biết sinh viên đóng trước hay sau hạn.

Khoản chuyển cho học kỳ chưa có công nợ trở thành số dư có của học kỳ đó và được trừ khi hệ thống ghi nợ. Nếu tiền thừa về sau khi học kỳ kế tiếp đã mở đăng ký, hệ thống chuyển phần thừa sang học kỳ kế tiếp ngay trong giao dịch ghi tiền, vì lượt chuyển số dư tự động (HP-11) đã chạy xong. Thu tại quầy vẫn bị chặn khi học phí chưa sẵn sàng: nhân viên còn hẹn lại được với sinh viên.

Phòng Tài vụ không còn chức năng gán giao dịch cho sinh viên. Giao dịch chỉ ở trạng thái chưa khớp khi không nhận ra mã thanh toán, hoặc mã không ứng với sinh viên hay học kỳ nào. Phòng Tài vụ xem các giao dịch này, xử lý với người chuyển ngoài hệ thống và bỏ qua kèm lý do. Các giao dịch đã gán trước đây giữ nguyên phiếu thu và nhật ký.

Quyết định này thay phần hàng chờ gán thủ công của [ADR-0011](./0011-sepay-voi-ma-thanh-toan-tat-dinh.md) và phần giữ giao dịch SePay chưa đủ điều kiện của [ADR-0020](./0020-hoc-phi-theo-tin-chi.md).
