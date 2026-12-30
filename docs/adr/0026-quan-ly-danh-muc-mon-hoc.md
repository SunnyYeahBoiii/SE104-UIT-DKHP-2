# 0026. Phòng Đào tạo quản lý danh mục môn học BM2

> [ADR-0039](./0039-danh-sach-mon-hoc-theo-hoc-ky.md) thay danh mục hiện hành dùng chung bằng danh sách riêng của từng
> học kỳ. Việc khoá sửa môn chỉ xét học kỳ đang chọn.

Để cập nhật môn cho BM3 và BM4, Phòng Đào tạo quản lý môn học, môn TH đi kèm, môn tương đương và điều kiện tiên quyết ngay trên thẻ Danh sách môn học. Quyết định này thay thế phần danh mục môn học chỉ đọc trong [ADR-0019](./0019-thu-hep-pham-vi-du-lieu-nen.md).

Phòng Đào tạo nhập **số tín chỉ** của môn. Hệ thống tính số tiết từ tín chỉ (× 15 với LT, × 30 với TH) và chỉ
hiển thị, không cho nhập. Công thức QĐ2 giữ nguyên, và không còn trường hợp số tiết không chia hết.

Môn học được giữ để bảo toàn lớp mở, lượt đăng ký và kết quả học tập, kể cả lượt đăng ký đã huỷ.
Giao diện và API áp dụng quy định về xóa danh mục của [ADR-0033](./0033-khong-xoa-du-lieu-danh-muc-va-ho-so.md).

Phòng Đào tạo chọn kỳ ở thẻ **Danh sách môn học** và chốt danh mục trong giai đoạn **Chuẩn bị**.
Mỗi kỳ giữ một bản chốt chỉ đọc gồm mã, tên, loại, số tiết, tín chỉ mặc định, cặp LT–TH, các mã môn
tương đương và các điều kiện đăng ký. Nếu tới mốc đăng ký khi kỳ chưa chốt, worker giữ kỳ ở **Chuẩn bị**.
Sau khi chốt, worker tiếp tục ở lần chạy kế tiếp theo lịch đã cấu hình, kể cả khi một mốc đã qua.

BM4, kiểm tra đăng ký, rà soát điều kiện và màn hình lịch sử đọc thuộc tính môn từ bản chốt của kỳ.
Tín chỉ thực tế tiếp tục lấy từ môn mở BM4, còn tín chỉ và mức phí đã ghi tiếp tục lấy từ dòng đăng ký.
Thay đổi danh mục hiện hành áp dụng cho các kỳ tương lai chưa chốt. Khi nâng cấp, hệ thống lấy danh
mục tại thời điểm migration làm bản chốt cho các kỳ đã qua Chuẩn bị. Dữ liệu trước thời điểm đó
được giới hạn ở những giá trị đang có trong hệ thống.

Khi có kỳ đang ở **Đăng ký** hoặc **Điều chỉnh**, API và giao diện không cho thêm, sửa môn học. Đối tượng ưu
tiên lưu riêng theo kỳ nên chỉ khoá theo từng kỳ ([ADR-0038](./0038-chot-doi-tuong-uu-tien-truoc-dang-ky.md)). Việc chốt danh mục cho kỳ đang Chuẩn bị và việc sửa chương trình học vẫn thực hiện được.

## Môn tương đương theo danh mục UIT

Một dòng `course_equivalence` có hai khóa ngoại đến `course`. Khi A khai báo B là môn tương đương,
hệ thống xét kết quả của B cho A và xét cả điều kiện đăng ký của B khi đăng ký A. Hệ thống chỉ
tra cứu các mã được khai báo trực tiếp. Chiều B → A phải được khai báo riêng. Riêng khi xét trùng
trên cùng phiếu, chỉ cần một trong hai chiều để từ chối cặp A và B bất kể thứ tự chọn.

Khi nâng cấp, mỗi nhóm cũ được chuyển thành các cặp có đủ hai chiều. Các bản chốt cũ vẫn giữ
nguyên JSON và được đọc theo quy tắc nhóm cũ. Chỉnh sửa môn chỉ thay đổi các liên kết đi từ môn đó.

## Dữ liệu mẫu

[Danh mục dùng cho seed](../../apps/api/prisma/seed/uit-courses.json) lưu các trường BM2 từ
[Portal UIT](https://portal.uit.edu.vn/danh-muc-mon-hoc?mo=1) ngày 30/12/2026. Có 679 mã còn mở
lớp với tổng tín chỉ từ 1 đến 10. Trong đó 389 môn được tách thành LT và TH. Môn chỉ có TH
giữ mã gốc. Điều kiện và môn tương đương gắn vào mã gốc. Các mã đích ngoài danh sách được
giữ trong tệp nguồn để đối chiếu và bỏ qua khi tạo khóa ngoại.

Lệnh `bun run db:seed` tạo lại toàn bộ dữ liệu dev trong một giao dịch, bao gồm bản chốt của
các học kỳ mẫu. Chỉ dùng lệnh này trên cơ sở dữ liệu có thể thay thế toàn bộ. Migration riêng
giữ lại dữ liệu hiện hữu và không tự nạp danh mục UIT.
