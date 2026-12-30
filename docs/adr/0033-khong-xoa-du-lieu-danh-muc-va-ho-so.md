# 0033. Không cung cấp thao tác xóa cho hồ sơ và danh mục

> [ADR-0039](./0039-danh-sach-mon-hoc-theo-hoc-ky.md) cho phép xoá chương trình học. Các dữ liệu khác vẫn theo quyết định này.

Ứng dụng không hiển thị nút Xóa và API không cung cấp thao tác xóa cho hồ sơ sinh viên, môn học, Khoa, Ngành, chương trình học hoặc lớp học phần. Các bản ghi này được giữ để bảo toàn đăng ký, học phí, lịch sử học tập và nhật ký.

Lớp không đủ sĩ số hoặc không dùng nữa được xử lý bằng thao tác đóng lớp ở ADR-0027 và ADR-0035, không phải xóa bản ghi. Khi cần ngừng sử dụng hồ sơ hoặc danh mục, nhóm sẽ bổ sung trạng thái ngừng hoạt động ở quyết định riêng.
