# 0037. Áp dụng tỉ lệ giảm cao nhất, bỏ độ ưu tiên của đối tượng

Sinh viên thuộc nhiều đối tượng ưu tiên được giảm học phí theo đối tượng có tỉ lệ giảm lớn nhất. Các tỉ lệ không cộng dồn. Đối tượng không còn độ ưu tiên: cột `priority` bị xoá khỏi cơ sở dữ liệu, API, giao diện và dữ liệu mẫu.

Trước đây Phòng Đào tạo phải nhập cả độ ưu tiên và tỉ lệ. Hai giá trị có thể mâu thuẫn: đối tượng có độ ưu tiên cao hơn nhưng tỉ lệ thấp hơn làm sinh viên được giảm ít hơn mức đáng được hưởng. Chỉ dùng tỉ lệ thì kết quả luôn có lợi nhất cho sinh viên và không cần cảnh báo trùng độ ưu tiên.

Khi nhiều đối tượng có cùng tỉ lệ, số tiền như nhau. Hệ thống lấy đối tượng được tạo trước để hồ sơ, học phí, quầy thu và BM7 hiện cùng một tên.

Quyết định này không hồi tố. Khoản nợ đã ghi giữ tỉ lệ đã chốt (HP-06). Học kỳ chưa ghi nợ tính theo quy tắc mới.

Quy tắc này khác câu chữ của QĐ1 trong đề bài, vốn lấy đối tượng có độ ưu tiên cao nhất. Hai cách cho cùng kết quả khi độ ưu tiên được xếp theo tỉ lệ giảm.

Quyết định này thay phần chọn đối tượng theo độ ưu tiên của [ADR-0024](./0024-gan-doi-tuong-uu-tien-thu-cong.md).
