# 0022. Gia hạn đóng học phí theo danh sách sinh viên

Mỗi học kỳ có một hạn đóng học phí chung. Phòng Đào tạo chọn từ 0 đến 3 đợt gia hạn cho từng học kỳ. Nếu chọn 0 đợt, học kỳ chỉ có hạn chung. Mỗi đợt được chọn có một hạn đóng mới và một danh sách Excel riêng gồm các sinh viên được gia hạn.

Trước khi bắt đầu đăng ký học phần, Phòng Đào tạo phải chốt số đợt gia hạn, hạn đóng học phí chung và hạn của từng đợt đã chọn. Từ khi mở đăng ký học phần, số đợt và các hạn này được giữ nguyên, kể cả khi đợt gia hạn tương ứng chưa mở. Quyết định này thay thế phần cho phép sửa hạn đóng học phí chưa tới trong HK-06.

Phòng Đào tạo chủ động mở từng đợt theo thứ tự bằng thao tác “Mở đợt tiếp theo”. Ngay khi mở đợt mới, hệ thống khóa danh sách đợt liền trước. Việc nhập thành công danh sách của một đợt không tự động mở đợt kế tiếp.

Phòng Đào tạo nhập danh sách Excel cho đợt vừa mở. Khi nhập danh sách thành công, hệ thống tự động áp dụng hạn đã chốt của đợt đó cho các sinh viên trong danh sách.

Sinh viên phải được gia hạn tuần tự trong cùng học kỳ. Đợt 2 yêu cầu sinh viên đã được gia hạn đợt 1. Đợt 3 yêu cầu sinh viên đã được gia hạn đợt 2. Nếu thiếu đợt liền trước, dòng Excel của sinh viên đó không hợp lệ.

Hệ thống kiểm tra toàn bộ tệp trước khi áp dụng gia hạn. Nếu có bất kỳ dòng nào không hợp lệ, hệ thống từ chối cả tệp, giữ nguyên danh sách và hạn đóng hiện có, đồng thời hiển thị số dòng và nguyên nhân của từng lỗi để Phòng Đào tạo sửa rồi nhập lại.

Khi danh sách chưa bị khóa, Phòng Đào tạo được nhập lại tệp để thay thế toàn bộ danh sách hiện tại. Hệ thống phải hiển thị bản xem trước các sinh viên được thêm, bị loại và hạn mới trước khi xác nhận.

Cách này cho phép xử lý nhiều sinh viên trong một lần nhập mà vẫn giữ nguyên hạn của những sinh viên khác. Khi xét quá hạn, hệ thống dùng hạn riêng của sinh viên đã được gia hạn.
