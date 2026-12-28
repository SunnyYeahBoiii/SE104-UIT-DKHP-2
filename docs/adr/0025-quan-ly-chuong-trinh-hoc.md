# 0025. Phòng Đào tạo quản lý chương trình học BM3

Nhóm đưa chương trình học BM3 trở lại phạm vi đồ án, thay thế phần loại bỏ BM3 trong [ADR-0019](./0019-thu-hep-pham-vi-du-lieu-nen.md). Phòng Đào tạo thêm, sửa, xoá chương trình và các dòng môn theo học kỳ đề xuất để lập kế hoạch mở môn. Khoa và ngành là danh mục nạp sẵn, chỉ đọc.

Mỗi ngành có một chương trình chung cho mọi khoá tuyển sinh và hệ đào tạo, theo phạm vi của BM3. Khoa được xác định từ ngành. Khi Phòng Đào tạo sửa chương trình, mọi khoá và hệ của ngành đó cùng dùng nội dung cập nhật.

Phòng Đào tạo tra cứu BM3 để tự lập tệp Excel thời khoá biểu. Hệ thống giữ quy trình nhập BM4 hiện có, không tự đề xuất môn, cảnh báo chênh lệch hay chặn mở môn dựa trên BM3. Sửa BM3 không làm thay đổi danh sách môn đã mở.
