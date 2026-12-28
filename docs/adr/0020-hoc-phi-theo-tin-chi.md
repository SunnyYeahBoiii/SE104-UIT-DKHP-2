# 0020. Tính học phí theo tín chỉ với bảng phí theo khoá và hệ đào tạo

Nhóm chọn công thức theo tín chỉ của QĐ5 và bỏ khoản thu cố định mỗi học kỳ chính trong [ADR-0003](./0003-mo-hinh-hoc-phi-lai.md). Mỗi cặp khoá tuyển sinh và hệ đào tạo có một bảng đơn giá LT và TH để Phòng Tài vụ có thể áp dụng mức thu riêng cho từng nhóm sinh viên.

Phòng Tài vụ phải chốt bảng phí cho từng cặp khoá và hệ trước khi mở đợt đăng ký. Đơn giá áp dụng cho học kỳ được giữ nguyên từ lúc mở đăng ký. Việc chốt bảng phí chưa mở thanh toán cho sinh viên.

Nếu còn thiếu bảng phí khi mở đăng ký, sinh viên vẫn được đăng ký và hệ thống cảnh báo Phòng Tài vụ. Các phiếu thuộc cặp khoá và hệ đó ở trạng thái chờ bảng phí, chưa phát sinh công nợ và chưa được thanh toán. Khi có giá, hệ thống chỉ tính các dòng đăng ký còn hiệu lực trên phiếu.

Cùng một bảng phí và loại môn, sinh viên trả cùng đơn giá tín chỉ khi học lần đầu, học lại hoặc học cải thiện, kể cả trong học kỳ hè. Cách tính này giữ công thức của QĐ5 cho mọi lần học. Hình thức học vẫn phục vụ nghiệp vụ đăng ký.

## Thời điểm ghi nhận công nợ

Trong cả hai giai đoạn Đăng ký và Điều chỉnh, sinh viên chỉ xem học phí dự kiến. Thêm hoặc huỷ lớp làm thay đổi số tiền dự kiến mà chưa phát sinh công nợ hay mở thanh toán cho học kỳ đó.

Khi chốt phiếu cuối giai đoạn Điều chỉnh, hệ thống ghi nhận công nợ từ các dòng đăng ký còn hiệu lực. Sinh viên có thể đóng học phí sau khi chốt. Cách này tránh phát sinh tiền đóng thừa do sinh viên thay đổi đăng ký trong đợt.

Quyết định này chưa quy định cách chuyển đổi công nợ đã phát sinh theo mô hình cũ.
