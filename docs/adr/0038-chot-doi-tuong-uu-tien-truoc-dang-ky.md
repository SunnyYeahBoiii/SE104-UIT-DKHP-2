# 0038. Mỗi học kỳ một bảng đối tượng ưu tiên, chốt trước khi mở đăng ký

Mỗi học kỳ có bảng đối tượng ưu tiên riêng, gồm tên và tỉ lệ giảm của từng đối tượng. Phòng Đào tạo chọn học kỳ ở trang Đối tượng ưu tiên và khoá, sửa bảng của kỳ đó rồi chốt. Chốt kỳ nào chỉ khoá bảng của kỳ đó, nên vẫn chuẩn bị được kỳ sau trong lúc kỳ hiện tại đang đăng ký.

Bảng chỉ sửa được khi học kỳ của nó đang **Chuẩn bị** và chưa chốt. Không có thao tác bỏ chốt. Kỳ chưa chốt ở lại **Chuẩn bị** khi tới mốc đăng ký, giống danh mục môn học ([ADR-0026](./0026-quan-ly-danh-muc-mon-hoc.md)) và bảng phí ([ADR-0020](./0020-hoc-phi-theo-tin-chi.md)). Worker mở kỳ ở lần chạy kế tiếp sau khi đủ ba lần chốt.

Mã đối tượng và danh sách sinh viên thuộc đối tượng dùng chung cho mọi kỳ. Việc gán đối tượng cho sinh viên không bị khoá theo bảng. Mã không đổi được sau khi tạo, vì các kỳ nhận ra cùng một đối tượng qua mã. Sinh viên thuộc một đối tượng không có trong bảng của kỳ thì không được giảm theo đối tượng đó ở kỳ ấy.

Học phí của kỳ nào đọc bảng của kỳ đó. Trang sinh viên không gắn với một kỳ nên hiện tỉ lệ của kỳ đang trong đợt đăng ký; nếu không có thì lấy kỳ Chuẩn bị gần nhất, rồi tới kỳ mới nhất.

Học kỳ mới được chép sẵn bảng của học kỳ liền trước bằng trigger trong cơ sở dữ liệu, vì ứng dụng chưa có chức năng tạo học kỳ và học kỳ có thể được thêm từ nhiều nguồn. Sau khi chép, sửa bảng của kỳ này không đổi bảng của kỳ khác. Khi nâng cấp, mọi học kỳ đã có đều nhận một bản của bảng đang dùng.

Phương án một bảng dùng chung đã được xem xét. Cách đó đơn giản hơn, nhưng chốt cho kỳ đang đăng ký sẽ khoá luôn việc chuẩn bị cho kỳ sau.

Khi nâng cấp, các kỳ đã qua Chuẩn bị không có thời điểm chốt. Kỳ đang Chuẩn bị phải được chốt trước mốc đăng ký.
