# 0022. Gia hạn đóng học phí theo danh sách sinh viên

Mỗi học kỳ có một hạn đóng học phí chung. Phòng Đào tạo chọn từ 0 đến 3 đợt gia hạn cho từng học kỳ. Nếu chọn 0 đợt, học kỳ chỉ có hạn chung. Mỗi đợt được chọn có một hạn đóng mới và một danh sách Excel riêng gồm các sinh viên được gia hạn.

Trước khi bắt đầu đăng ký học phần, Phòng Đào tạo phải chốt số đợt gia hạn, hạn đóng học phí chung và hạn của từng đợt đã chọn. Từ khi mở đăng ký học phần, số đợt và các hạn này được giữ nguyên, kể cả khi đợt gia hạn tương ứng chưa mở. Quyết định này thay thế phần cho phép sửa hạn đóng học phí chưa tới trong HK-06.

Phòng Đào tạo chủ động mở từng đợt theo thứ tự bằng thao tác “Mở đợt tiếp theo”. Ngay khi mở đợt mới, hệ thống khóa danh sách đợt liền trước. Việc nhập thành công danh sách của một đợt không tự động mở đợt kế tiếp.

Phòng Đào tạo nhập danh sách Excel cho đợt vừa mở. Khi nhập danh sách thành công, hệ thống tự động áp dụng hạn đã chốt của đợt đó cho các sinh viên trong danh sách.

Sinh viên phải được gia hạn tuần tự trong cùng học kỳ. Đợt 2 yêu cầu sinh viên đã được gia hạn đợt 1. Đợt 3 yêu cầu sinh viên đã được gia hạn đợt 2. Nếu thiếu đợt liền trước, dòng Excel của sinh viên đó không hợp lệ.

Hệ thống kiểm tra toàn bộ tệp trước khi áp dụng gia hạn. Nếu có bất kỳ dòng nào không hợp lệ, hệ thống từ chối cả tệp, giữ nguyên danh sách và hạn đóng hiện có, đồng thời hiển thị số dòng và nguyên nhân của từng lỗi để Phòng Đào tạo sửa rồi nhập lại.

Khi danh sách chưa bị khóa, Phòng Đào tạo được nhập lại tệp để thay thế toàn bộ danh sách hiện tại. Hệ thống phải hiển thị bản xem trước các sinh viên được thêm, bị loại và hạn mới trước khi xác nhận.

Cách này cho phép xử lý nhiều sinh viên trong một lần nhập mà vẫn giữ nguyên hạn của những sinh viên khác. Khi xét quá hạn, hệ thống dùng hạn riêng của sinh viên đã được gia hạn.

## Vận hành và chuyển đổi dữ liệu (#65)

Từ thư mục gốc, chạy `bun run --cwd apps/api db:generate` và `bun run --cwd apps/api db:deploy`, sau đó khởi động lại API và worker. Migration giữ hạn chung của các kỳ đã mở, ghi nhận 0 đợt cho các kỳ này và không thay đổi sổ học phí. Không cần chạy lại seed. Các kỳ đang chuẩn bị cần được chốt hạn trước khi worker mở đăng ký.

Tại **Học kỳ và khung giờ** (`/staff/terms`), Phòng Đào tạo lưu hạn chung trong phần mốc thời gian, chọn số đợt và bấm **Chốt hạn học phí**. Hạn đợt 1 sau hạn chung, các hạn tiếp theo phải tăng dần. Kỳ không gia hạn vẫn cần chốt 0 đợt. Sửa hạn chung trong lúc chuẩn bị sẽ yêu cầu chốt lại. Worker chỉ mở đăng ký khi cả bảng phí và các hạn đều đã chốt.

## Nhập danh sách

- Từ khi mở đăng ký đến trước khi đóng học kỳ, chọn **Mở đợt tiếp theo**. Cần có danh sách hợp lệ ở đợt trước để mở đợt mới. Đợt mới mở chưa có danh sách nên chưa thay đổi hạn của ai.
- Nhập tệp `.xlsx` tối đa 2 MB, một trang tính, tối đa 10.000 dòng dữ liệu. Dòng đầu có một cột `MSSV`. Các cột khác được bỏ qua. Mỗi MSSV gồm 8 chữ số, có hồ sơ trong hệ thống và chỉ xuất hiện một lần. Định dạng văn bản giúp giữ số 0 đầu mã. Không dùng công thức. Tệp trống bị từ chối để tránh xóa nhầm cả danh sách.
- Tệp có lỗi hiển thị số dòng theo Excel và nguyên nhân. Tải báo cáo CSV UTF-8 để sửa. Tệp hợp lệ hiển thị danh sách thêm và loại trước khi xác nhận, kể cả lần nhập đầu tiên.
- Khi xác nhận, máy chủ đọc lại tệp, kiểm tra phiên bản danh sách và trạng thái đợt trong giao dịch có khóa học kỳ. Nếu người khác đã thay thế danh sách hoặc mở đợt sau, cần tải lại và xem trước lại. Việc chốt hạn, mở đợt và ghi danh sách đều có nhật ký.
- Hạn của sinh viên là hạn đợt cao nhất còn tên trong cùng kỳ. Khi bị loại khỏi đợt 1, sinh viên trở về hạn chung. Khi bị loại khỏi đợt 2 hoặc 3, sinh viên trở về hạn đợt liền trước. BM7 và bản xuất Excel hiển thị hạn riêng. Tổng quan quá hạn, công nợ, trang học phí, thu tại quầy và xét giao dịch SePay dùng cùng quy tắc. Sinh viên còn nợ vẫn có mặt trong BM7 trong thời gian gia hạn.
