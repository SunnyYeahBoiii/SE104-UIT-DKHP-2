# 0028. Học phần có LT và TH phải đăng ký cùng nhau

Khi một học phần có môn LT và môn TH đi kèm, sinh viên phải chọn lớp LT và một nhóm TH trong cùng lượt đăng ký. API từ chối mọi request chỉ có một phần, kể cả khi sinh viên đã đạt LT trước đó. Việc hủy một phần tiếp tục hủy phần còn lại.

Ở màn hình đăng ký, khi chọn một lớp LT, các lớp khác của cùng môn bị ẩn khỏi lựa chọn. Nếu lớp LT chỉ có một nhóm TH, hệ thống chọn nhóm đó ngay. Nếu có nhiều nhóm TH, lớp LT được giữ ở trạng thái đã chọn và sinh viên phải chọn đúng một nhóm; chọn nhóm sẽ tự chọn lớp LT. Sau khi chọn một nhóm, các nhóm còn lại bị ẩn hoặc vô hiệu hóa. API áp dụng cùng ràng buộc, không chỉ dựa vào giao diện.

Môn TH đứng riêng, không có môn LT đi kèm, vẫn là lớp thường và đăng ký độc lập. LT và TH vẫn lưu thành hai dòng đăng ký để giữ sĩ số, lịch và điểm riêng, nhưng trạng thái đăng ký của hai dòng là một ràng buộc nghiệp vụ.
