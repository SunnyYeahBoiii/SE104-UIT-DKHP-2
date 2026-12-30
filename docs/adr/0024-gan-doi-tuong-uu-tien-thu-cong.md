# 0024. Phòng Đào tạo tự gán đối tượng ưu tiên

Để đáp ứng BM1 và QĐ1, nhóm đưa tỉnh và huyện trở lại phạm vi hồ sơ sinh viên, thay thế phần loại bỏ hai danh mục này trong [ADR-0019](./0019-thu-hep-pham-vi-du-lieu-nen.md). Danh mục mẫu được định nghĩa tĩnh trong repo, dùng chung cho seed và API, chỉ đọc. Hồ sơ lưu mã huyện; tỉnh được xác định từ huyện. Thông tin huyện thuộc vùng sâu, vùng xa dùng để tham khảo khi xét ưu tiên. Hệ thống không tự gán diện chính sách từ quê quán.

Phòng Đào tạo chọn tất cả các diện phù hợp với sinh viên. Hồ sơ lưu đầy đủ các diện đã chọn. Hệ thống tự áp dụng một diện có độ ưu tiên cao nhất theo HS-02 và không cộng dồn các tỉ lệ giảm.

Khi nhiều diện cùng có độ ưu tiên cao nhất, hệ thống chọn diện có tỉ lệ giảm lớn nhất trong nhóm đó để bảo đảm quyền lợi sinh viên. Diện có độ ưu tiên thấp hơn không được chọn dù có tỉ lệ giảm lớn hơn. Hồ sơ, tính học phí và báo cáo BM7 dùng chung quy tắc này.

> [ADR-0037](./0037-ap-dung-ti-le-giam-cao-nhat.md) đã bỏ độ ưu tiên: hệ thống luôn áp dụng diện có tỉ lệ giảm lớn nhất.
