# 0020. Tính học phí theo tín chỉ với bảng phí theo khoá và hệ đào tạo

Nhóm chọn công thức theo tín chỉ của QĐ5 và bỏ khoản thu cố định mỗi học kỳ chính trong [ADR-0003](./0003-mo-hinh-hoc-phi-lai.md). Mỗi cặp khoá tuyển sinh và hệ đào tạo có một bảng đơn giá LT và TH để Phòng Tài vụ có thể áp dụng mức thu riêng cho từng nhóm sinh viên.

Phòng Tài vụ phải chốt bảng phí cho từng cặp khoá và hệ trước khi mở đợt đăng ký. Đơn giá áp dụng cho học kỳ được giữ nguyên từ lúc mở đăng ký. Việc chốt bảng phí chưa mở thanh toán cho sinh viên.

Nếu còn thiếu bảng phí khi mở đăng ký, sinh viên vẫn được đăng ký và hệ thống cảnh báo Phòng Tài vụ. Các phiếu thuộc cặp khoá và hệ đó ở trạng thái chờ bảng phí, chưa phát sinh công nợ và chưa được thanh toán. Khi có giá, hệ thống chỉ tính các dòng đăng ký còn hiệu lực trên phiếu.

Cùng một bảng phí và loại môn, sinh viên trả cùng đơn giá tín chỉ khi học lần đầu, học lại hoặc học cải thiện, kể cả trong học kỳ hè. Cách tính này giữ công thức của QĐ5 cho mọi lần học. Hình thức học vẫn phục vụ nghiệp vụ đăng ký.

## Thời điểm ghi nhận công nợ

Trong cả hai giai đoạn Đăng ký và Điều chỉnh, sinh viên chỉ xem học phí dự kiến. Thêm hoặc huỷ lớp làm thay đổi số tiền dự kiến mà chưa phát sinh công nợ hay mở thanh toán cho học kỳ đó.

Khi chốt phiếu cuối giai đoạn Điều chỉnh, hệ thống ghi nhận công nợ từ các dòng đăng ký còn hiệu lực. Sinh viên có thể đóng học phí sau khi chốt. Cách này tránh phát sinh tiền đóng thừa do sinh viên thay đổi đăng ký trong đợt.

## Triển khai trong #59

Tại `/staff/fees`, Phòng Tài vụ kiểm tra giá LT và TH rồi chọn **Khóa bảng phí** cho kỳ đang chuẩn bị. API `POST /api/finance/terms/:id/lock-fees` lưu thời điểm khóa trên học kỳ và sao chép các cặp đủ giá vào `term_fee`. Chỉ Tài vụ được gọi API này, cần phiên đăng nhập và CSRF. Nhật ký lưu người thực hiện, kỳ và các cặp được thêm.

Worker chuyển kỳ chỉ mở đăng ký khi kỳ đã khóa. Nếu một cặp thiếu LT hoặc TH thì toàn bộ phiếu của cặp đó chờ giá. Sau khi điền đủ hai giá, Tài vụ chọn **Bổ sung giá** cho kỳ cần xử lý. Thao tác này dùng cùng API và chỉ thêm cặp chưa có. Nếu phiếu đã chốt, hệ thống ghi sổ ngay trong giao dịch bổ sung.

Khi kết thúc Điều chỉnh, worker chốt hồ sơ tính phí trên phiếu, kể cả phiếu chờ giá. Mỗi phiếu có tiền học tạo một dòng `CREDIT_TUITION` và tối đa một dòng `DISCOUNT`. Giảm trừ được làm tròn xuống trên tổng tiền trước giảm. Mốc `billed_at` ngăn ghi trùng. Trước khi đủ điều kiện, giao dịch SePay được giữ ở trạng thái chưa khớp, thu tại quầy và gán giao dịch bị chặn.

> [ADR-0036](./0036-tu-ghi-nhan-chuyen-khoan-bo-gan-thu-cong.md) đã đổi câu cuối: giao dịch SePay có mã đúng luôn được ghi ngay, thành số dư có nếu học kỳ chưa ghi nợ. Chỉ thu tại quầy còn bị chặn.

## Chuyển dữ liệu cũ

Sao lưu cơ sở dữ liệu và tạm dừng các tiến trình ghi khi triển khai. Chạy `bun run --cwd apps/api db:generate` và `bun run --cwd apps/api db:deploy` từ thư mục gốc, sau đó khởi động lại API và worker. Không cần seed lại.

- Giữ nguyên sổ kỳ đang học và đã đóng.
- Với kỳ chuẩn bị, đăng ký hoặc điều chỉnh, migration thêm bút toán đảo cho học phí cố định, phụ thu và giảm trừ cũ còn hiệu lực. Giữ nguyên phiếu thu, thanh toán và số dư có. Khoản đã đóng được trừ khi tính số còn lại.
- Các kỳ đã mở đăng ký hoặc điều chỉnh lấy giá hiện có tại thời điểm chuyển đổi. Kỳ chuẩn bị vẫn cần Tài vụ khóa giá.
- Chạy worker bằng `bun run --cwd apps/api worker` khi thử chuyển giai đoạn. Biến `DKHP_REGISTRATION_NOW` chỉ thay đồng hồ đăng ký của API, không làm worker tự chuyển kỳ.
