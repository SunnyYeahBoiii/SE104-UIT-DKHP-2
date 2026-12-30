# 0039. Mỗi học kỳ một danh sách môn học, chương trình học chỉ lưu theo khoá

Mỗi học kỳ có một danh sách môn học (BM2) riêng, gồm loại, số tín chỉ, số tiết, môn LT đi kèm, môn tương đương và điều kiện tiên quyết của từng môn. Phòng Đào tạo chọn học kỳ ở thẻ Danh sách môn học, sửa danh sách của kỳ đó rồi chốt. Sửa hoặc chốt kỳ nào chỉ ảnh hưởng kỳ đó, nên vẫn chuẩn bị được kỳ sau trong lúc kỳ hiện tại đang đăng ký. Cách làm giống đối tượng ưu tiên ([ADR-0038](./0038-chot-doi-tuong-uu-tien-truoc-dang-ky.md)).

Danh sách chỉ sửa được khi học kỳ của nó đang **Chuẩn bị** và chưa chốt. Không có thao tác bỏ chốt. Kỳ chưa chốt ở lại **Chuẩn bị** khi tới mốc đăng ký.

Trước đây các kỳ chưa chốt dùng chung một danh mục hiện hành, và danh mục đó bị khoá khi có bất kỳ kỳ nào đang đăng ký. Vì vậy kỳ sau không sửa được môn dù chưa chốt.

Bảng `course` chỉ giữ định danh, mã và tên, để lớp học phần, kết quả học tập và chương trình học trỏ tới cùng một môn qua các kỳ. Các thuộc tính còn lại nằm trong bản của từng kỳ (`term_course_catalog`). Thêm ở kỳ này một mã đã có ở kỳ khác thì dùng lại môn đó. Mã môn là duy nhất trong toàn hệ thống. Tên trong bản đã chốt không đổi khi môn được đổi tên ở kỳ khác.

Học kỳ mới được chép sẵn danh sách của học kỳ liền trước bằng trigger trong cơ sở dữ liệu, vì ứng dụng chưa có chức năng tạo học kỳ. Khi nâng cấp, kỳ đã có bản chốt giữ nguyên bản đó. Kỳ chưa có bản nhận một bản chép của danh mục hiện hành, sau đó các bảng dùng chung `course_equivalence` và `prerequisite` được xoá.

## Chương trình học

Chương trình học (BM3) đã phân biệt theo khoá tuyển sinh, nên không lưu thêm bản theo học kỳ. Ô Phiên bản chương trình và các bản BM3 lưu lúc chốt BM2 được bỏ.

Phòng Đào tạo xoá được một chương trình sau bước xác nhận. Thao tác này xoá chương trình và các dòng môn của nó, không xoá môn học. Chương trình chỉ để tra cứu, không có đăng ký, học phí hay kết quả học tập nào trỏ tới, nên xoá không làm mất lịch sử. Nhật ký lưu nội dung chương trình trước khi xoá.
