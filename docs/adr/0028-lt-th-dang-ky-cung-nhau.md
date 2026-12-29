# 0028. Học phần có LT và TH phải đăng ký cùng nhau

- Sửa đổi: 2026-12-29, bỏ việc tự chọn nhóm TH khi lớp LT chỉ có một nhóm (issue #63)

Khi một học phần có môn LT và môn TH đi kèm, sinh viên phải chọn lớp LT và một nhóm TH trong cùng lượt đăng ký. API từ chối mọi request chỉ có một phần, kể cả khi sinh viên đã đạt LT trước đó. Việc hủy một phần tiếp tục hủy phần còn lại.

Ở màn hình đăng ký, khi chọn một lớp LT, các lớp khác của cùng môn bị ẩn khỏi lựa chọn. Lớp LT được giữ ở trạng thái đã chọn và sinh viên phải tự chọn đúng một nhóm TH của lớp đó, kể cả khi chỉ có một nhóm; hệ thống không chọn thay, để sinh viên luôn xem lịch và sĩ số của nhóm trước khi gửi. Nút Đăng ký bị khoá cho đến khi đủ cặp. Sau khi chọn một nhóm, các nhóm còn lại bị ẩn hoặc vô hiệu hóa. Bỏ chọn một bên thì bỏ chọn cả cặp. API áp dụng cùng ràng buộc, không chỉ dựa vào giao diện.

Quan hệ ghép lấy từ lớp cha trong dữ liệu, không suy đoán theo mã lớp. API trả về cho mỗi lớp cờ `requiresPractice` và lý do `pairingIssue`, để web và API dùng chung một định nghĩa. Lớp LT của môn có TH nhưng chưa mở nhóm nào thì chưa đăng ký được. Phiếu cũ đang giữ lớp LT mà thiếu nhóm TH thì phải huỷ lớp LT rồi đăng ký lại cả cặp.

Môn TH đứng riêng, không có môn LT đi kèm, vẫn là lớp thường và đăng ký độc lập. LT và TH vẫn lưu thành hai dòng đăng ký để giữ sĩ số, lịch và điểm riêng, nhưng trạng thái đăng ký của hai dòng là một ràng buộc nghiệp vụ.
