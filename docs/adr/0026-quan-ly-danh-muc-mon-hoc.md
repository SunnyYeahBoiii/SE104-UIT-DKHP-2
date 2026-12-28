# 0026. Phòng Đào tạo quản lý danh mục môn học BM2

Để cập nhật môn cho BM3 và BM4, Phòng Đào tạo quản lý môn học, môn TH đi kèm, môn tương đương và điều kiện tiên quyết ngay trên thẻ Danh sách môn học. Quyết định này thay thế phần danh mục môn học chỉ đọc trong [ADR-0019](./0019-thu-hep-pham-vi-du-lieu-nen.md).

Để bảo toàn lịch sử, không được xoá môn đã có lớp mở, lượt đăng ký hoặc kết quả học tập. Lượt đăng ký đã huỷ vẫn thuộc lịch sử đăng ký. Việc huỷ một lớp mở trong học kỳ không cho phép xoá môn khỏi danh mục BM2.

Phòng Đào tạo phải chốt các thuộc tính môn, môn đi kèm, tương đương và tiên quyết trước khi học kỳ bắt đầu Đăng ký. Sau mốc đó, thay đổi danh mục chỉ áp dụng cho học kỳ mở sau; các môn mở và điều kiện của học kỳ đang đăng ký giữ nguyên.
