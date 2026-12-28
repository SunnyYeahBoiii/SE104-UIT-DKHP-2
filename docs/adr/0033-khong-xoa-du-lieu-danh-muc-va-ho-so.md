# 0033. Không cung cấp thao tác xóa cho hồ sơ và danh mục

Ứng dụng không hiển thị nút Xóa và API không cung cấp thao tác xóa cho hồ sơ sinh viên, môn học, Khoa, Ngành, chương trình học hoặc lớp học phần. Các bản ghi này được giữ để bảo toàn đăng ký, học phí, lịch sử học tập và nhật ký.

Lớp không đủ sĩ số được xử lý bằng nghiệp vụ hủy lớp ở ADR-0027, không phải xóa bản ghi. Khi cần ngừng sử dụng hồ sơ hoặc danh mục, nhóm sẽ bổ sung trạng thái ngừng hoạt động ở quyết định riêng.
