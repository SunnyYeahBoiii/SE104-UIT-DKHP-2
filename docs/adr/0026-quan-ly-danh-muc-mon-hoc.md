# 0026. Phòng Đào tạo quản lý danh mục môn học BM2

Để cập nhật môn cho BM3 và BM4, Phòng Đào tạo quản lý môn học, môn TH đi kèm, môn tương đương và điều kiện tiên quyết ngay trên thẻ Danh sách môn học. Quyết định này thay thế phần danh mục môn học chỉ đọc trong [ADR-0019](./0019-thu-hep-pham-vi-du-lieu-nen.md).

Phòng Đào tạo nhập **số tín chỉ** của môn. Hệ thống tính số tiết từ tín chỉ (× 15 với LT, × 30 với TH) và chỉ
hiển thị, không cho nhập. Công thức QĐ2 giữ nguyên, và không còn trường hợp số tiết không chia hết.

Môn học được giữ để bảo toàn lớp mở, lượt đăng ký và kết quả học tập, kể cả lượt đăng ký đã huỷ.
Giao diện và API áp dụng quy định về xóa danh mục của [ADR-0033](./0033-khong-xoa-du-lieu-danh-muc-va-ho-so.md).

Phòng Đào tạo chọn kỳ ở thẻ **Danh sách môn học** và chốt danh mục trong giai đoạn **Chuẩn bị**.
Mỗi kỳ giữ một bản chốt chỉ đọc gồm mã, tên, loại, số tiết, tín chỉ mặc định, cặp LT–TH, nhóm tương
đương và các điều kiện đăng ký. Nếu tới mốc đăng ký khi kỳ chưa chốt, worker giữ kỳ ở **Chuẩn bị**.
Sau khi chốt, worker tiếp tục ở lần chạy kế tiếp theo lịch đã cấu hình, kể cả khi một mốc đã qua.

BM4, kiểm tra đăng ký, rà soát điều kiện và màn hình lịch sử đọc thuộc tính môn từ bản chốt của kỳ.
Tín chỉ thực tế tiếp tục lấy từ môn mở BM4, còn tín chỉ và mức phí đã ghi tiếp tục lấy từ dòng đăng ký.
Thay đổi danh mục hiện hành áp dụng cho các kỳ tương lai chưa chốt. Khi nâng cấp, hệ thống lấy danh
mục tại thời điểm migration làm bản chốt cho các kỳ đã qua Chuẩn bị. Dữ liệu trước thời điểm đó
được giới hạn ở những giá trị đang có trong hệ thống.
