# 0025. Phòng Đào tạo quản lý chương trình học BM3

Nhóm đưa chương trình học BM3 trở lại phạm vi đồ án, thay thế phần loại bỏ BM3 trong [ADR-0019](./0019-thu-hep-pham-vi-du-lieu-nen.md). Phòng Đào tạo thêm, sửa chương trình và các dòng môn theo học kỳ đề xuất để lập kế hoạch mở môn. Khoa và ngành là danh mục nạp sẵn, chỉ đọc.

Mỗi chương trình xác định bởi bộ ngành × khóa tuyển sinh × hệ đào tạo. Khoa được xác định từ ngành.
Sau khi tạo, bộ ba định danh được giữ cố định. Phòng Đào tạo chỉnh sửa danh sách môn, học kỳ khuyến nghị
và ghi chú trong bản hiện hành. Chương trình được giữ theo ADR-0033.

Khi chốt BM2, hệ thống lưu bản BM3 theo học kỳ. Bản đã lưu chỉ đọc và giữ mã, tên môn tại thời điểm chốt.
Các kỳ đã chốt trước khi có BM3 hiện thông báo chưa có bản lưu.

Phòng Đào tạo tra cứu BM3 để tự lập tệp Excel thời khoá biểu. Hệ thống giữ quy trình nhập BM4 hiện có, không tự đề xuất môn, cảnh báo chênh lệch hay chặn mở môn dựa trên BM3. Sửa BM3 không làm thay đổi danh sách môn đã mở.
