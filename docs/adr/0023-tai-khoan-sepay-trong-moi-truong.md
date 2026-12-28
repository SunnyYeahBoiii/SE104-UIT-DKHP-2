# 0023. Cấu hình tài khoản nhận học phí ngoài ứng dụng

Tài khoản ngân hàng nhận học phí được cấu hình bằng biến môi trường triển khai. Hệ thống dùng cùng giá trị cho QR, kiểm tra tài khoản nhận trong webhook SePay và đối soát giao dịch. Bảng phí và màn hình tham số của Phòng Tài vụ không lưu hoặc chỉnh sửa tài khoản này.

Đổi tài khoản là thao tác vận hành trên môi trường triển khai, không phải nghiệp vụ của Phòng Tài vụ.

Chỉ môi trường production kết nối SePay thật. Local và test dùng mock hoặc dữ liệu seed, không gửi giao dịch tới tài khoản ngân hàng thật.
