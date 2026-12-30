# 0025. Phòng Đào tạo quản lý chương trình học BM3

> [ADR-0039](./0039-danh-sach-mon-hoc-theo-hoc-ky.md) đã bỏ bản BM3 lưu theo học kỳ và cho phép xoá chương trình.

Nhóm đưa chương trình học BM3 trở lại phạm vi đồ án, thay thế phần loại bỏ BM3 trong [ADR-0019](./0019-thu-hep-pham-vi-du-lieu-nen.md). Phòng Đào tạo thêm, sửa chương trình và các dòng môn theo học kỳ đề xuất để lập kế hoạch mở môn. Khoa và ngành là danh mục nạp sẵn, chỉ đọc.

Mỗi chương trình xác định bởi bộ ngành × khóa tuyển sinh × hệ đào tạo. Khoa được xác định từ ngành.
Sau khi tạo, bộ ba định danh được giữ cố định. Phòng Đào tạo chỉnh sửa danh sách môn, học kỳ khuyến nghị
và ghi chú trong bản hiện hành. Chương trình được giữ theo ADR-0033.

Khi chốt BM2, hệ thống lưu bản BM3 theo học kỳ. Bản đã lưu chỉ đọc và giữ mã, tên môn tại thời điểm chốt.
Các kỳ đã chốt trước khi có BM3 hiện thông báo chưa có bản lưu.

Phòng Đào tạo tra cứu BM3 để tự lập tệp Excel thời khoá biểu. Hệ thống giữ quy trình nhập BM4 hiện có, không tự đề xuất môn, cảnh báo chênh lệch hay chặn mở môn dựa trên BM3. Sửa BM3 không làm thay đổi danh sách môn đã mở.

## Dữ liệu kiểm thử

Seed BM3 lấy mã môn và học kỳ khuyến nghị từ các bảng kế hoạch giảng dạy do UIT công bố cho [khóa 2023](https://student.uit.edu.vn/chuong-trinh-dao-tao/ctdt-khoa-2023), [khóa 2024](https://student.uit.edu.vn/chuong-trinh-dao-tao/ctdt-khoa-2024) và [khóa 2025](https://student.uit.edu.vn/cqui/ctdt-khoa-2025). Seed bổ sung các học phần có mã và học kỳ cụ thể trong bảng kế hoạch giảng dạy. Học phần có cả LT và TH dùng hai dòng BM2 cùng học kỳ. Các tổ hợp CLC dùng kế hoạch chính quy làm dữ liệu tham chiếu để kiểm thử bộ lọc. Chương trình Hệ thống thông tin chính quy dùng chuyên ngành Hệ thống thông tin quản lý.

BM3 lưu danh sách môn và học kỳ khuyến nghị. Seed bỏ qua các nhóm tự chọn chưa có mã môn cụ thể và các mục thể chất hoặc quốc phòng tính riêng. Các phương án tốt nghiệp có mã trong bảng xuất hiện như các dòng môn mẫu, còn quy tắc chọn phương án nằm trong tài liệu UIT. Các mã có khoảng trắng của chương trình tiên tiến được ghép liền trong danh mục.

Cả 38 chương trình dùng [danh mục BM2 của UIT](./0026-quan-ly-danh-muc-mon-hoc.md).
Để khớp với các mã còn mở lớp, dữ liệu demo điều chỉnh ba ngành.

- Khoa học dữ liệu K18 dùng DS111 và DS111TH thay cho DS105 và DS105TH ở học kỳ 5.
- Truyền thông đa phương tiện K20 bỏ MM305 và MM306, giữ MM304 ở học kỳ 8.
- Trí tuệ nhân tạo K18–K20 bổ sung CS106TH cùng CS106 ở học kỳ 4.

Tổng tín chỉ trong dữ liệu mẫu chỉ tính các học phần được giữ lại trong từng chương trình.
