# Yêu cầu hệ thống DKHP

Tài liệu này là đặc tả nghiệp vụ và phi chức năng của hệ thống. Thuật ngữ in đậm được định nghĩa trong
[CONTEXT.md](../CONTEXT.md). Đề gốc nằm ở [de-bai.md](./de-bai.md). Lý do của các quyết định lớn nằm trong
[adr/](./adr/).

Mỗi quy tắc có một mã (ví dụ `DK-05`). **Mọi quy tắc phải có ít nhất một test tham chiếu mã của nó** (xem
[ADR-0016](./adr/0016-chien-luoc-kiem-thu.md)). Cột "Nguồn" ghi QĐ của đề, hoặc "Mở rộng" nếu là phần bổ sung
(xem [ADR-0001](./adr/0001-mo-rong-pham-vi-so-voi-de.md)).

## 1. Phạm vi

Hệ thống phục vụ ba nghiệp vụ:

1. **Sinh viên đăng ký học phần:** tra cứu lớp mở, đăng ký, huỷ, xem phiếu đăng ký (BM5) và thời khoá biểu; xem
   công nợ và đóng học phí.
2. **Phòng Đào tạo quản lý đăng ký học phần:** hồ sơ sinh viên (BM1, chỉ các thông tin việc đăng ký và tính học
   phí cần) và tài khoản sinh viên, đối tượng ưu tiên, khoá tuyển sinh; mốc thời gian của học kỳ và khung giờ đăng
   ký; giới hạn tín chỉ; nhập thời khoá biểu học kỳ (BM4) từ tệp Excel của trường; điều chỉnh lớp học phần; danh
   sách sinh viên của lớp (BB01).
3. **Phòng Tài vụ quản lý đóng học phí:** bảng phí và đơn giá, công nợ theo sổ cái, thu tại quầy
   và chuyển khoản qua SePay (BM6), xem và bỏ qua giao dịch chưa khớp, đối soát tự động, báo cáo sinh viên chưa đóng học phí (BM7).

Dữ liệu mà ba nghiệp vụ trên cần đọc nhưng không quản lý là **dữ liệu nền**: nạp sẵn bằng seed, hệ thống chỉ đọc
(HS-09, [ADR-0019](./adr/0019-thu-hep-pham-vi-du-lieu-nen.md)).

Phần mở rộng so với đề, đều phục vụ ba nghiệp vụ trên:

- hệ đào tạo: sinh viên, lớp học phần và bảng phí đều gắn với một hệ
- lớp học phần có sĩ số, lịch học theo ngày; kiểm tra trùng lịch và hết chỗ
- vòng đời học kỳ và đợt đăng ký (Đăng ký, Điều chỉnh, chốt phiếu)
- điều kiện tiên quyết, đăng ký có điều kiện, môn tương đương, hình thức học
- học phí lai (cố định theo khoá + phụ thu theo tín chỉ), sổ cái công nợ, tính lại học phí khi sửa hồ sơ
- thanh toán online qua SePay (VietQR) và thu tại quầy, email khi đóng đủ

### Ngoài phạm vi

- Quản lý quyết định trạng thái, bảo lưu, thôi học và đổi ngành. Sinh viên có hồ sơ được coi là đang học.
- Quản lý các danh mục chỉ đọc gồm hệ đào tạo, khoa, ngành học, giảng viên và phòng học.
- Tiến độ chương trình và môn tự do.
- Lập năm học và học kỳ. Học kỳ là dữ liệu nền; Phòng Đào tạo chỉ sửa mốc thời gian.
- Nhập hàng loạt từ CSV/Excel, trừ thời khoá biểu học kỳ (BM4).
- Vai trò Quản trị, quản lý tài khoản nhân viên. Tài khoản Phòng Đào tạo và Phòng Tài vụ nạp sẵn.
- Quản lý điểm: nhập điểm, bảng điểm, GPA, tín chỉ tích lũy, xếp loại. Môn đã học và điểm học phần là dữ liệu
  nền, hệ thống chỉ đọc (xem [ADR-0018](./adr/0018-diem-la-du-lieu-dau-vao.md)).
- Khoản điều chỉnh công nợ, huỷ phiếu thu, hoàn tiền. Đóng thừa chỉ thành số dư có; sai sót công nợ sửa ngoài hệ
  thống.
- Thông báo trong ứng dụng, SMS. Thông báo duy nhất là email khi đóng đủ.
- Cấm thi. Phòng khảo thí làm ngoài hệ thống, dựa trên báo cáo BM7.
- Giảng viên dùng hệ thống. Giảng viên chỉ là mã và tên để hiển thị trên lớp.
- Chuyển học kỳ từ Đang học sang Kết thúc.
- Xét tốt nghiệp, cấp bằng.
- Rút môn sau khi chốt phiếu.
- Danh sách chờ khi lớp đầy.
- Môn song hành.
- Tự động xếp thời khoá biểu và phòng học, lịch thi, đánh giá giảng viên.
- Đa ngôn ngữ (chỉ tiếng Việt), ứng dụng di động native.
- SSO và đăng nhập qua bên thứ ba.

## 2. Vai trò và quyền

Có ba vai trò. Tài khoản Phòng Đào tạo và Phòng Tài vụ là dữ liệu nền; tài khoản sinh viên sinh ra cùng hồ sơ
(HS-13). Một tài khoản có thể giữ nhiều vai trò.

| Vai trò | Mã | Được làm |
|---|---|---|
| Sinh viên | `STUDENT` | Tra cứu lớp, đăng ký và huỷ lớp của chính mình. Xem phiếu đăng ký, thời khoá biểu, công nợ, QR học phí, phiếu thu. |
| Phòng Đào tạo | `ACADEMIC_OFFICE` | Hồ sơ và tài khoản sinh viên, đối tượng ưu tiên, khoá tuyển sinh, danh sách môn học (BM2), chương trình học (BM3). Mốc thời gian học kỳ, khung giờ đăng ký, giới hạn tín chỉ. Thời khoá biểu học kỳ (BM4), điều chỉnh lớp học phần. Danh sách sinh viên của lớp. |
| Phòng Tài vụ | `FINANCE_OFFICE` | Đơn giá và bảng phí. Thu tại quầy (BM6). Xem và bỏ qua giao dịch chưa khớp. Báo cáo BM7. Tài khoản nhận học phí do môi trường triển khai cấu hình. |

| Mã | Quy tắc | Nguồn |
|---|---|---|
| QV-01 | Chỉ Phòng Đào tạo được tạo, sửa hồ sơ sinh viên, đối tượng ưu tiên và khoá tuyển sinh; đối tượng ưu tiên có thể xóa khi chưa được sử dụng. | Mở rộng |
| QV-02 | Sinh viên chỉ đọc và thao tác trên dữ liệu của chính mình. | Mở rộng |
| QV-03 | Mọi command (thao tác ghi) đều được ghi vào nhật ký kiểm toán chỉ ghi thêm: người làm, vai trò, thời điểm, dữ liệu vào, kết quả. | Mở rộng |
| QV-04 | Khi tài khoản đã đăng nhập nhưng không có quyền truy cập URL hoặc thao tác, API trả 403 và không ghi dữ liệu. Web chuyển người dùng về trang chính của vai trò hiện tại. | ADR-0032 |

## 3. Hồ sơ sinh viên và dữ liệu nền

| Mã | Quy tắc | Nguồn |
|---|---|---|
| HS-02 | Phòng Đào tạo chọn và lưu tất cả các diện ưu tiên của sinh viên. Hồ sơ, tính học phí và BM7 chỉ áp dụng một diện có tỉ lệ giảm lớn nhất. Nếu nhiều diện cùng tỉ lệ, lấy diện được tạo trước để mọi nơi hiện cùng một tên. Không cộng dồn. Phòng Đào tạo thêm, sửa, xoá đối tượng ưu tiên nhưng không xoá được đối tượng đang có sinh viên. Mỗi học kỳ có một bảng đối tượng ưu tiên riêng (tên, tỉ lệ giảm); mã và danh sách sinh viên dùng chung. Học kỳ mới chép bảng của học kỳ liền trước. Bảng chỉ sửa được khi học kỳ của nó ở `PREPARATION` và chưa chốt. Chốt kỳ nào chỉ khoá bảng của kỳ đó; kỳ chưa chốt thì không vào `REGISTRATION`. Thay đổi tỉ lệ chỉ áp dụng cho khoản nợ phát sinh sau đó (HP-06). | QĐ1, ADR-0024, ADR-0037, ADR-0038 |
| HS-09 | Dữ liệu nền chỉ đọc được nạp sẵn gồm hệ đào tạo (`CQUI`, `CTTT`, `CLC`, `CNTN`, `BCU`, `VB2CQ`, `LTĐH`…), năm học và học kỳ, khoa, ngành học, tỉnh, huyện, giảng viên, phòng học, môn đã học và điểm học phần của sinh viên, tài khoản Phòng Đào tạo và Phòng Tài vụ. | Mở rộng, ADR-0019, ADR-0026 |
| HS-11 | Hồ sơ sinh viên gồm các trường BM1 theo HS-18. Phòng Đào tạo thêm, sửa hồ sơ từng cái một. Sinh viên có hồ sơ được coi là đang học. | QĐ1, Mở rộng |
| HS-12 | Mã số sinh viên là duy nhất và không sửa được sau khi tạo. Hồ sơ sinh viên không có thao tác Xóa trên giao diện và API để bảo toàn tài khoản, đăng ký, công nợ và lịch sử. | Mở rộng, ADR-0033 |
| HS-13 | Tạo hồ sơ thì tạo luôn tài khoản sinh viên trong cùng giao dịch, tên đăng nhập là mã số sinh viên, mật khẩu ban đầu ngẫu nhiên hiện một lần duy nhất cho Phòng Đào tạo. Phòng Đào tạo đặt lại mật khẩu bằng cùng cơ chế sinh mật khẩu tạm thời. Sinh viên bắt buộc đổi mật khẩu ở lần đăng nhập kế tiếp. Hồ sơ không bị xóa nên tài khoản cũng được giữ nguyên. | Mở rộng, ADR-0033 |
| HS-14 | Sửa khoá, hệ đào tạo hoặc đối tượng ưu tiên của sinh viên thì tính lại học phí (HP-12). Các dòng đăng ký đã có giữ nguyên, kể cả khi khác hệ mới: DK-19 chỉ xét lúc đăng ký. | Mở rộng |
| HS-15 | Phòng Đào tạo thêm và sửa khóa tuyển sinh. Không có thao tác Xóa khóa. | Mở rộng, ADR-0033 |
| HS-16 | Danh mục tỉnh, huyện là dữ liệu mẫu tĩnh trong repo, dùng chung cho seed và API, chỉ đọc. Mỗi huyện thuộc một tỉnh và có thông tin về diện vùng sâu, vùng xa. Khi lập hoặc sửa hồ sơ, Phòng Đào tạo chọn tỉnh rồi chọn huyện thuộc tỉnh đó. Hệ thống chỉ chấp nhận cặp tỉnh, huyện hợp lệ. Đổi quê quán không tự thay đổi đối tượng ưu tiên. | BM1, QĐ1, ADR-0024 |
| HS-17 | Danh mục khoa và ngành học được nạp sẵn và chỉ đọc. Mỗi khoa có thể có nhiều ngành, mỗi ngành thuộc một khoa. Khi lập hồ sơ, Phòng Đào tạo chọn khoa rồi chọn một ngành thuộc khoa đó cho sinh viên. | BM1, QĐ1 |
| HS-18 | Hồ sơ sinh viên BM1 gồm MSSV, họ tên, ngày sinh, giới tính, email, quê quán (tỉnh, huyện), khoa, ngành, khóa tuyển sinh, hệ đào tạo và các đối tượng ưu tiên được chọn. Bộ dữ liệu mẫu được nạp như dữ liệu nhận từ hệ thống khác. Phòng Đào tạo thêm và sửa các trường này, trừ MSSV. | BM1, QĐ1, ADR-0030 |
| HS-19 | Bấm vào một dòng trong danh sách sinh viên để mở trang chi tiết theo MSSV. Bên dưới hồ sơ BM1, hiển thị toàn bộ phiếu đăng ký theo từng học kỳ. Mỗi nhóm có tên học kỳ, trạng thái chốt phiếu, danh sách môn, tín chỉ và trạng thái từng dòng đăng ký. Bỏ tab Nhật ký trên trang chi tiết và giữ nguyên nhật ký kiểm toán của hệ thống. | Biên bản họp, ADR-0031 |

## 4. Đào tạo

| Mã | Quy tắc | Nguồn |
|---|---|---|
| DT-01 | Môn học có đúng một loại: LT hoặc TH. Học phần có cả hai phần được khai báo thành hai môn: môn TH đi kèm có mã môn LT thêm hậu tố `TH` (ví dụ `IT004TH`) và trỏ tới môn LT đó; mỗi môn LT có tối đa một môn TH đi kèm. Môn TH đứng riêng (không có môn LT đi kèm, ví dụ `CE119`) giữ mã không hậu tố. | QĐ2, ADR-0002 |
| DT-02 | Phòng Đào tạo nhập số tín chỉ mặc định của môn (số nguyên dương). Hệ thống tính số tiết = số tín chỉ × 15 (LT) hoặc × 30 (TH), nên luôn đúng QĐ2: số tín chỉ = số tiết / 15 (LT) hoặc số tiết / 30 (TH). | QĐ2 |
| DT-04 | Môn tương đương được coi là một môn khi xét trùng môn, tiên quyết và hình thức học. | Mở rộng |
| DT-05 | Điều kiện tiên quyết gồm Tiên quyết (phải Đạt) và Học trước (phải có lần học có điểm). Không hỗ trợ song hành. Khi thiết lập điều kiện, hệ thống từ chối quan hệ tạo chu trình. | Mở rộng |
| DT-06 | Một năm học có HK1, HK2 và có thể có học kỳ hè. | QĐ4 |
| DT-07 | Môn mở của học kỳ được tạo khi nhập thời khoá biểu: môn có ít nhất một lớp trong học kỳ. Môn mở mang số tín chỉ của học kỳ đó (lấy từ thời khoá biểu, trống thì lấy mặc định của môn, có thể bằng 0). Học phí của một dòng đăng ký dùng tín chỉ của môn mở, nên đổi danh mục không làm đổi lịch sử. | QĐ4, ADR-0017 |
| DT-08 | Lớp học phần thuộc một môn mở và một hệ đào tạo, có sĩ số tối đa > 0, không bao giờ vượt. Giảng viên có thể chưa phân công. Lớp có thể ghi khoá dành cho (một năm nhập học hoặc mọi khoá; chỉ để hiển thị và lọc, không chặn đăng ký), ngôn ngữ giảng dạy và ghi chú (chỉ hiển thị). Lớp có 0 hoặc nhiều buổi học; lớp không có buổi học (đồ án, khoá luận, nhóm thực hành HT2…) không bao giờ trùng lịch. | Mở rộng |
| DT-09 | Buổi học: thứ 2–8, tiết bắt đầu ≤ tiết kết thúc trong khoảng 1–10, phòng (có thể chưa xếp), ngày bắt đầu ≤ ngày kết thúc, nhịp lặp (mỗi tuần hoặc cách tuần). Ngày học là ngày bắt đầu cộng bội số của nhịp, không quá ngày kết thúc. Học xen kẽ là hai nhóm cách tuần, nhóm sau bắt đầu muộn hơn nhóm trước một tuần. | Mở rộng |
| DT-10 | Khi nhập thời khoá biểu hoặc điều chỉnh lớp, hệ thống cảnh báo trùng phòng và trùng giảng viên nhưng không chặn. | Mở rộng |
| DT-11 | Nhóm thực hành là con của một lớp LT có môn TH đi kèm, mã là mã lớp LT thêm `.n` (n ≥ 1, không cần liên tiếp, không giới hạn số nhóm). Lớp LT có nhóm thực hành ghi một hình thức thực hành, áp cho mọi nhóm con, không trộn. HT1 (`SCHEDULED`): mỗi nhóm có buổi học cố định. HT2 (`SELF_SCHEDULED`): nhóm không có buổi học, giảng viên và sinh viên tự hẹn lịch ngoài hệ thống. Mỗi nhóm có sĩ số riêng, không phụ thuộc sĩ số lớp LT. Hình thức thực hành chỉ sửa được khi học kỳ ở `PREPARATION`. | Mở rộng, ADR-0002 |
| DT-12 | Lớp của môn TH đứng riêng là lớp thường: có buổi học, không có hình thức thực hành, không có lớp cha, mã giữ nguyên (ví dụ `CE119.Q11.1`). | Mở rộng, ADR-0002 |
| DT-13 | Phòng Đào tạo thêm, sửa, xoá chương trình học BM3 và các dòng môn học. Mỗi dòng gắn một môn học với học kỳ đề xuất và ghi chú tùy chọn. Xoá chương trình phải qua bước xác nhận và không xoá môn học. | BM3, QĐ3, ADR-0025, ADR-0039 |
| DT-14 | Mỗi bộ ngành × khóa tuyển sinh × hệ đào tạo có tối đa một chương trình. Khoa được xác định từ ngành. Chương trình lưu theo khoá, không có bản theo học kỳ. | BM3, ADR-0025, ADR-0039 |
| DT-15 | Phòng Đào tạo tham khảo BM3 khi tự lập tệp Excel thời khoá biểu cho BM4. Hệ thống không tự đề xuất môn mở, cảnh báo hay từ chối tệp vì khác BM3. Việc sửa BM3 không thay đổi các môn đã mở. | QĐ3, BM4, ADR-0025 |
| DT-16 | Trong mục Chương trình học, Phòng Đào tạo dùng thẻ Danh sách môn học (BM2) để tra cứu, thêm và sửa môn. Mỗi môn có mã, tên, loại LT/TH, số tín chỉ và số tiết tính theo DT-02. Phòng Đào tạo được thiết lập môn TH đi kèm, môn tương đương và điều kiện tiên quyết. | BM2, QĐ2, ADR-0026 |
| DT-17 | Không có nút Xóa môn và API không cung cấp thao tác Xóa. Môn, lớp, đăng ký và kết quả học tập liên quan luôn được giữ nguyên. | ADR-0026, ADR-0033 |
| DT-18 | Mỗi học kỳ có một danh sách môn học riêng, gồm cả môn đi kèm, tương đương và tiên quyết. Học kỳ mới chép danh sách của học kỳ liền trước. Danh sách chỉ sửa được khi học kỳ của nó ở `PREPARATION` và chưa chốt. Chốt kỳ nào chỉ khoá danh sách của kỳ đó; kỳ chưa chốt thì không vào `REGISTRATION`. Môn mở, tín chỉ và điều kiện xét đăng ký của các kỳ khác không đổi. | BM2, QĐ2, ADR-0026, ADR-0039 |

### Thời khoá biểu học kỳ

| Mã | Quy tắc | Nguồn |
|---|---|---|
| TKB-01 | Phòng Đào tạo nhập thời khoá biểu học kỳ (BM4) từ tệp Excel theo mẫu của trường. Một lần nhập tạo môn mở, lớp học phần, nhóm thực hành, buổi học và hình thức thực hành của cả học kỳ. | QĐ4, Mở rộng |
| TKB-05 | Import Excel kiểm tra toàn bộ file trước khi ghi. Có lỗi thì từ chối cả file, không tạo hoặc thay đổi dữ liệu, hiển thị lỗi theo dòng trong dialog và cho tải báo cáo lỗi. | ADR-0032 |
| TKB-02 | Chỉ nhập khi học kỳ ở `PREPARATION`. Nhập lại thì thay toàn bộ dữ liệu thời khoá biểu của học kỳ đó. Theo kiểu tất cả hoặc không, trả báo cáo lỗi theo từng dòng. | Mở rộng |
| TKB-03 | Bộ nhập không tạo dữ liệu nền. Mã môn phải có trong danh mục môn học; mã giảng viên và mã phòng (nếu có) phải có trong dữ liệu nền; hệ đào tạo phải là một hệ có sẵn. | Mở rộng |
| TKB-04 | Dòng có cột THỰC HÀNH = 0 là lớp LT (hoặc lớp thường). Dòng THỰC HÀNH = 1 có mã `<mã lớp LT>.n` là nhóm thực hành của lớp LT đó và thuộc môn TH đi kèm, dù tệp ghi mã môn LT (dòng thực hành `AI002` vào `AI002TH`). Dòng thực hành của môn TH đứng riêng là lớp thường. Cột HTGD (`HT1`/`HT2`) của các nhóm là hình thức thực hành của lớp LT cha; các nhóm của một lớp phải cùng HTGD. | Mở rộng |
| TKB-05 | Cột TỐ TC là tín chỉ của môn mở; trống thì lấy tín chỉ mặc định của môn. Mọi dòng của cùng một môn phải cùng tín chỉ, lệch thì báo lỗi dòng. Tín chỉ 0 hợp lệ. | ADR-0017 |
| TKB-06 | Mỗi dòng có lịch tạo một buổi học: THỨ, TIẾT (chuỗi chữ số, `0` là tiết 10), PHÒNG HỌC, NBD, NKT, CÁCH TUẦN (`1` mỗi tuần, `2` cách tuần). Dòng có THỨ và TIẾT là `*` hoặc trống thì không tạo buổi học. | Mở rộng |
| TKB-07 | SĨ SỐ lấy phần số đứng trước ngoặc (`120(0)` → 120). KHOÁ HỌC quy về năm nhập học: `16` → 2021, `2021` → 2021, `0` → mọi khoá. Cột ngôn ngữ (cột cuối, không tiêu đề: `VN`, `EN`) và GHICHU lưu để hiển thị. Bỏ qua KHOA QL và Đã ĐK. | Mở rộng |

### Điều chỉnh lớp học phần

| Mã | Quy tắc | Nguồn |
|---|---|---|
| LHP-01 | Ở `PREPARATION`, Phòng Đào tạo thêm và sửa lớp học phần, nhóm thực hành và buổi học tự do. Không có thao tác Xóa lớp; lớp không dùng nữa thì đóng theo LHP-02. | Mở rộng, ADR-0033, ADR-0035 |
| LHP-02 | Trong `REGISTRATION`, không thêm lớp, không đổi lịch và hình thức thực hành; chỉ sửa sĩ số tối đa (không thấp hơn số đã đăng ký), giảng viên hoặc phòng còn trống. Ở `PREPARATION` và `REGISTRATION`, Phòng Đào tạo được đóng lớp, kể cả lớp không đủ sĩ số. Hệ thống hủy mọi dòng đăng ký của lớp, trả chỗ và ghi lý do; lớp đã đóng không nhận đăng ký và không sửa được. Sau khi `REGISTRATION` kết thúc và trước `ADJUSTMENT`, Phòng Đào tạo được hủy cụm LT–TH dưới sĩ số tối thiểu: hệ thống đóng mọi lớp còn mở của cụm và hủy mọi dòng đăng ký trong một giao dịch, với lý do bắt buộc và nhật ký kiểm toán. Lớp đã đóng không mở lại; dữ liệu lớp và dòng đăng ký được giữ để tra cứu. Từ khi `ADJUSTMENT` bắt đầu, không đóng được lớp. | Mở rộng, ADR-0027, ADR-0035 |
| LHP-03 | Hủy dòng LT hủy nhóm TH con đang đăng ký; hủy dòng TH hủy lớp LT cha đang đăng ký. Dòng bị hủy không tạo lần học. Đóng lớp LT đóng luôn các nhóm TH con; đóng một nhóm TH không đóng lớp LT và các nhóm khác. Riêng hủy cụm theo LHP-04 thì chọn lớp nào cũng đóng cả cụm. | ADR-0002, ADR-0027, ADR-0035 |
| LHP-04 | Mỗi cụm LT–TH có sĩ số tối thiểu do Phòng Đào tạo cấu hình trước khi mở đăng ký. Cụm gồm lớp LT và các nhóm TH con, đếm mỗi sinh viên tối đa một lần. Ngưỡng đặt ở lớp LT, chỉ sửa ở `PREPARATION`, không lớn hơn sĩ số tối đa của lớp LT; cụm chưa đặt ngưỡng không bị đánh dấu và không hủy được. Sau Đăng ký, hệ thống đánh dấu cụm dưới ngưỡng để Phòng Đào tạo xác nhận hủy; không tự động hủy. | ADR-0027 |

### Học kỳ

| Mã | Quy tắc | Nguồn |
|---|---|---|
| HK-01 | Mã học kỳ = năm bắt đầu của năm học + số kỳ (1, 2, 3 = hè). Ví dụ `20251`. | Mở rộng |
| HK-02 | Thứ tự mốc thời gian bắt buộc: bắt đầu Đăng ký < kết thúc Đăng ký ≤ bắt đầu Điều chỉnh < kết thúc Điều chỉnh < hạn đóng học phí. | Mở rộng |
| HK-03 | Giai đoạn học kỳ chuyển tự động theo mốc thời gian: `PREPARATION` → `REGISTRATION` → `ADJUSTMENT` → `IN_PROGRESS`. Không chuyển ngược. Chỉ vào `REGISTRATION` khi đã chốt danh sách môn học (DT-18), bảng phí (HP-01) và đối tượng ưu tiên (HS-02); chưa đủ thì kỳ ở lại `PREPARATION`. Giai đoạn `CLOSED` có trong vòng đời nhưng việc chuyển sang đó nằm ngoài phạm vi; không quy tắc nào dựa vào nó. | Mở rộng |
| HK-04 | Tại mọi thời điểm có tối đa một học kỳ đang ở `REGISTRATION` hoặc `ADJUSTMENT`. | Mở rộng |
| HK-05 | Giai đoạn Đăng ký chia thành các khung giờ đăng ký theo khoá. Giai đoạn Điều chỉnh mở cho mọi khoá. | Mở rộng |
| HK-06 | Năm học và học kỳ là dữ liệu nền; Phòng Đào tạo không lập học kỳ, chỉ sửa năm mốc thời gian (bắt đầu và kết thúc Đăng ký, bắt đầu và kết thúc Điều chỉnh, hạn đóng học phí). Mốc chưa tới thì sửa được; với một khoảng: chưa bắt đầu thì sửa cả bắt đầu lẫn kết thúc, đã bắt đầu thì chỉ sửa kết thúc, đã kết thúc thì không sửa. Giá trị mới phải ≥ thời điểm hiện tại và vẫn giữ HK-02. | Mở rộng |
| HK-07 | Phòng Đào tạo thêm, sửa, xoá khung giờ đăng ký và gán khoá cho khung theo cùng luật thời gian của HK-06: khung chưa bắt đầu thì sửa tự do hoặc xoá, đang diễn ra thì chỉ sửa kết thúc, đã kết thúc thì không sửa. Khung nằm trong giai đoạn Đăng ký và có ít nhất một khoá. | Mở rộng |

## 5. Đăng ký

| Mã | Quy tắc | Nguồn |
|---|---|---|
| DK-01 | Mỗi sinh viên có tối đa một phiếu đăng ký cho mỗi học kỳ. Phiếu tạo khi sinh viên đăng ký lớp đầu tiên. | QĐ5 |
| DK-02 | Sinh viên chỉ đăng ký, huỷ lớp khi: học kỳ đang ở `REGISTRATION` hoặc `ADJUSTMENT`, và (nếu đang ở `REGISTRATION`) đang trong khung giờ của khoá mình. | Mở rộng |
| DK-03 | Chỉ đăng ký được lớp của môn có mở trong học kỳ. | QĐ5 |
| DK-20 | Chương trình học của ngành chỉ để tham khảo. Không chặn hoặc cảnh báo vì môn ngoài chương trình ngành. Các điều kiện đăng ký theo DK-10 vẫn áp dụng. | QĐ5, ADR-0025 |
| DK-19 | Chỉ đăng ký được lớp cùng hệ đào tạo với sinh viên. | Mở rộng |
| DK-04 | Mỗi phiếu có tối đa một dòng đăng ký còn hiệu lực cho mỗi môn (tính cả môn tương đương). | Mở rộng |
| DK-05 | Tiên quyết: môn Tiên quyết phải Đạt, môn Học trước phải có điểm, theo kết quả hiện hành và tính cả môn tương đương. Nếu sinh viên đã có lần học của môn tiên quyết nhưng lần học đó chưa có điểm thì cho đăng ký có điều kiện. | Mở rộng |
| DK-06 | Job hằng ngày xét các dòng đăng ký có điều kiện: khi điểm của lần học môn tiên quyết có mặt và là Không đạt, nếu phiếu còn trong đợt đăng ký thì tự huỷ dòng đó (trả chỗ, đảo phụ thu); nếu đã chốt thì giữ nguyên. Không có thông báo. | Mở rộng |
| DK-07 | Lớp mới không được trùng lịch với bất kỳ lớp nào còn hiệu lực trong phiếu. Hai buổi trùng khi cùng thứ, khoảng tiết giao nhau và có ít nhất một ngày học chung. Lớp không có buổi học, gồm nhóm thực hành HT2, không bao giờ trùng. | Mở rộng |
| DK-08 | Tổng tín chỉ của phiếu (không tính dòng đã huỷ) không vượt tối đa. Mức tối thiểu chỉ kiểm tra lúc chốt phiếu và chỉ cảnh báo cho Phòng Đào tạo. | Mở rộng |
| DK-09 | Lớp chỉ nhận thêm sinh viên khi số đã đăng ký < sĩ số tối đa. Không có danh sách chờ. | Mở rộng |
| DK-10 | Thứ tự kiểm tra cho mỗi lớp khi đăng ký: DK-02 → DK-03 → DK-19 → DK-04 → DK-11 → DK-05 → DK-07 → DK-08 → DK-09. Lỗi trả về là lỗi đầu tiên gặp phải của lớp đó. Giành chỗ (DK-09) luôn làm cuối cùng. | Mở rộng |
| DK-11 | Học phần có LT và TH đi kèm phải đăng ký đủ lớp LT và một nhóm TH trong cùng lượt. API từ chối request chỉ có một phần, kể cả sinh viên đã Đạt LT. Hai phần vẫn là hai dòng đăng ký riêng để giữ sĩ số, lịch và điểm. Hủy một phần hủy phần còn lại. Môn TH đứng riêng đăng ký độc lập. | Mở rộng, ADR-0002, ADR-0028 |
| DK-12 | Không có ngoại lệ đăng ký riêng nhóm TH của học phần có LT đi kèm. Sinh viên đã Đạt LT vẫn phải đăng ký lại LT nếu muốn đăng ký nhóm TH. | Mở rộng, ADR-0028 |
| DK-21 | Khi chọn lớp LT, các lớp khác của cùng môn bị ẩn. Sinh viên luôn phải tự chọn đúng một nhóm TH của lớp LT đó, kể cả khi chỉ có một nhóm; web không tự chọn thay và khoá nút Đăng ký cho đến khi đủ cặp. Chỉ chọn được nhóm TH sau khi đã chọn lớp LT cha. Sau khi chọn một nhóm, nhóm khác bị ẩn hoặc vô hiệu hóa. Bỏ chọn một bên thì bỏ chọn cả cặp. Lớp LT của môn có TH nhưng chưa mở nhóm nào thì không chọn được và web nêu lý do. API kiểm tra cặp LT–TH tương ứng theo dữ liệu lớp cha. | Biên bản họp, ADR-0028 |
| DK-13 | Không có thao tác đổi lớp. Muốn sang lớp khác thì huỷ rồi đăng ký lại; chỗ cũ được trả ngay khi huỷ. | Mở rộng |
| DK-14 | Huỷ lớp chỉ trong đợt đăng ký. Dòng đã huỷ không tạo lần học. | Mở rộng |
| DK-15 | Hết giai đoạn Điều chỉnh, mọi phiếu tự chốt: dòng `REGISTERED` thành `FINALIZED`. Sau khi chốt không có rút môn. | Mở rộng |
| DK-16 | Hình thức học được suy ra tự động lúc đăng ký: kết quả hiện hành là Không đạt → Học lại. Kết quả hiện hành là Đạt → Cải thiện. Còn lại → Lần đầu (kể cả học vượt). Không có môn tự do. | Mở rộng |
| DK-18 | Sinh viên gửi được nhiều lớp trong một lượt đăng ký. Mỗi lớp được xét và giành chỗ độc lập, theo thứ tự trong lượt: lớp này không đạt không làm lớp khác bị từ chối. Cặp LT–TH là một đơn vị ràng buộc và chỉ ghi nhận khi đủ cả hai phần. Kết quả trả về theo từng lớp, kèm lý do; lỗi hệ thống ở một lớp hoặc cặp không làm mất kết quả của các lớp khác. Nếu toàn bộ lựa chọn thành công, web hiện Sonner xanh; nếu có lỗi, web hiện dialog giữa màn hình liệt kê từng lớp, lớp lỗi màu đỏ và lớp đã giữ chỗ màu xanh. | Mở rộng, ADR-0029 |

## 6. Kết quả học tập (dữ liệu nền)

Xem [ADR-0018](./adr/0018-diem-la-du-lieu-dau-vao.md).

| Mã | Quy tắc | Nguồn |
|---|---|---|
| KQ-01 | Môn đã học (lần học của các học kỳ trước) và điểm học phần là dữ liệu nền, có sẵn từ hệ thống quản lý điểm của trường, thang 10, làm tròn tới 0,1. Hệ thống chỉ đọc để xét tiên quyết và hình thức học; không tính, không nhập, không hiển thị bảng điểm. Dòng đăng ký đã chốt trong hệ thống cũng trở thành lần học. | Mở rộng |
| KQ-02 | Đạt khi điểm học phần ≥ ngưỡng Đạt. | Mở rộng |
| KQ-03 | Lần học chưa có điểm là chưa có kết quả: không tính là Đạt, cũng không tính là Không đạt. | Mở rộng |
| KQ-04 | Kết quả hiện hành = lần Đạt gần nhất nếu có, nếu không thì lần học gần nhất. Tính cả môn tương đương. | Mở rộng |

## 7. Học phí

Xem [ADR-0003](./adr/0003-mo-hinh-hoc-phi-lai.md) và [ADR-0004](./adr/0004-so-cai-cong-no-append-only.md).

| Mã | Quy tắc | Nguồn |
|---|---|---|
| HP-01 | Mỗi (khoá, hệ đào tạo) có bảng phí gồm đơn giá tín chỉ LT và TH. Không có học phí cố định theo học kỳ. Phòng Tài vụ chốt bảng phí trước khi mở ĐKHP; đơn giá đã chốt giữ nguyên trong học kỳ đó. | QĐ5, ADR-0020 |
| HP-02 | Trong Đăng ký và Điều chỉnh, học phí chỉ là dự kiến. Khi phiếu được chốt cuối Điều chỉnh, hệ thống ghi nợ theo các dòng còn hiệu lực. Nếu thiếu bảng phí, sinh viên vẫn đăng ký nhưng chưa phát sinh công nợ và chưa được thanh toán. | ADR-0020 |
| HP-03 | Học phí = tổng số tín chỉ của các dòng đăng ký còn hiệu lực × đơn giá theo loại môn. Cùng một bảng phí áp dụng như nhau cho lần đầu, học lại, cải thiện và học kỳ hè. | QĐ5, ADR-0020 |
| HP-04 | Số tín chỉ của môn mở và đơn giá được chốt trước khi ĐKHP hoặc tại dòng đăng ký theo bảng phí đã khóa. Thay đổi danh mục và bảng phí sau đó không ảnh hưởng học kỳ đang chạy. | ADR-0017, ADR-0020 |
| HP-05 | Hủy lớp trước khi chốt phiếu không tạo công nợ. Nếu có giao dịch hoặc công nợ đã ghi nhận từ dữ liệu cũ, hệ thống giữ sổ cái append-only và ghi dòng đảo theo quy tắc tài chính. | ADR-0021, ADR-0027 |
| HP-06 | Giảm trừ = khoản nợ × tỉ lệ của đối tượng ưu tiên được áp dụng. Tỉ lệ được chốt lúc khoản nợ phát sinh và làm tròn xuống tới đồng. | QĐ1, QĐ7, ADR-0024 |
| HP-08 | Tiền lưu dưới dạng số nguyên đồng (VND), không dùng số thực. | Mở rộng |
| HP-09 | BM7: Số tiền đăng ký = tổng ghi nợ trước giảm. Số tiền phải đóng = Số tiền đăng ký − giảm trừ. Số tiền còn lại = Số tiền phải đóng − đã thanh toán. Luôn có Số tiền phải đóng ≤ Số tiền đăng ký. | QĐ7 |
| HP-10 | Báo cáo BM7 liệt kê sinh viên có số tiền còn lại > 0 của một học kỳ, xuất được Excel và PDF. | BM7 |
| HP-11 | Đóng thừa tạo số dư có, tự trừ vào học kỳ kế tiếp, kể cả khi tiền về sau lúc học kỳ kế tiếp đã mở đăng ký. Không có hoàn tiền. | Mở rộng |
| HP-12 | Khi sửa khoá, hệ hoặc đối tượng ưu tiên trong đợt đăng ký, hệ thống cập nhật học phí dự kiến. Sau khi phiếu đã chốt, khoản nợ đã ghi không tự đổi; thay đổi sau đó chỉ áp dụng cho học kỳ sau. | Mở rộng, ADR-0020 |
| HP-13 | Không có khoản điều chỉnh, không huỷ phiếu thu. Ngoài phiếu thu tại quầy, mọi dòng sổ cái do hệ thống sinh theo quy tắc. Sai sót công nợ được sửa ngoài hệ thống. | Mở rộng, ADR-0019 |

## 8. Thanh toán

Xem [ADR-0011](./adr/0011-sepay-voi-ma-thanh-toan-tat-dinh.md).

| Mã | Quy tắc | Nguồn |
|---|---|---|
| TT-01 | QR và thu tại quầy yêu cầu sinh viên đóng đủ toàn bộ số tiền còn phải đóng trong một lần. Giao dịch ngân hàng chuyển thiếu hoặc thừa vẫn được ghi đúng số thực nhận; chuyển thiếu có thể tạo thêm phiếu thu bổ sung. | QĐ6, ADR-0021 |
| TT-02 | Mã thanh toán = `HP` + mã số sinh viên + mã học kỳ, ví dụ `HP2352000120251`. | Mở rộng |
| TT-03 | QR học phí chỉ hiển thị khi số tiền còn lại > 0. Số tiền trên QR = số tiền còn lại tại lúc hiển thị, sinh viên không chỉnh được. | Mở rộng |
| TT-04 | Webhook SePay: kiểm tra header `Authorization: Apikey`, `transferType = in` và số tài khoản nhận. Lưu giao dịch với ràng buộc duy nhất trên `id` của SePay rồi trả 200 ngay. Xử lý ghi sổ ở worker. | Mở rộng |
| TT-05 | Một giao dịch SePay chỉ tạo tối đa một phiếu thu, dù webhook đến bao nhiêu lần. | Mở rộng |
| TT-06 | Ghi có đúng số tiền thực nhận. Thiếu thì còn nợ, và QR kế tiếp hiện phần còn lại. Thừa thì thành số dư có. | QĐ6 |
| TT-07 | Giao dịch có mã thanh toán đúng được tự ghi vào tài khoản sinh viên, kể cả khi quá hạn đóng hoặc học kỳ chưa ghi nợ. Giao dịch không nhận ra mã, hoặc mã không ứng với sinh viên hay học kỳ nào, ở trạng thái chưa khớp để Phòng Tài vụ xem và bỏ qua kèm lý do. Không có thao tác gán thủ công. | Mở rộng |
| TT-08 | Đối soát hằng ngày với API SePay: tự ghi giao dịch có trên ngân hàng mà webhook bỏ sót; các chỗ lệch còn lại được lưu theo từng lượt chạy, không có trang xem trên giao diện và không có thao tác sửa. | Mở rộng |
| TT-09 | Thu tại quầy dùng cùng cấu trúc phiếu thu với kênh `COUNTER`. | QĐ6 |
| TT-10 | Khi một thanh toán (mọi kênh, kể cả đối soát ghi bù) làm số tiền còn lại của học kỳ về 0 hoặc thấp hơn, hệ thống gửi email đóng đủ tới email trong hồ sơ sinh viên. Email đi qua outbox, gửi lỗi không ảnh hưởng việc ghi sổ. | Mở rộng |
| TT-11 | Sau khi thu tại quầy thành công, Phòng Tài vụ xem và in được phiếu thu BM6 vừa lập ngay tại quầy. Màn hình Thu tại quầy bỏ khối “Phiếu thu ca này”. | Biên bản họp, BM6 |
| TT-12 | Trên trang Phiếu thu, Phòng Tài vụ bấm vào một dòng để xem BM6 ngay bên dưới danh sách, giữ nguyên bộ lọc. Chọn dòng khác sẽ thay nội dung bằng phiếu tương ứng. Có thể in hoặc tải trực tiếp bản PDF của riêng phiếu đang xem, áp dụng cho cả thu tại quầy và chuyển khoản. | Biên bản họp, BM6 |
| TT-13 | Khi thu tại quầy lỗi do mạng hoặc lỗi tạm thời, Sonner có hành động Thử lại. Form giữ MSSV, học kỳ, số tiền, ghi chú và khóa chống lặp. Gửi lại cùng khóa không tạo phiếu thu trùng. Lỗi nghiệp vụ hoặc quyền dùng hành động riêng và không retry mù. | ADR-0032 |
| TT-14 | Thu tại quầy tự điền đúng số tiền còn phải đóng và không cho sửa khác số đó. API kiểm tra lại công nợ ngay trước khi tạo phiếu; nếu số tiền đã thay đổi hoặc đã đủ, từ chối và yêu cầu tải lại. | ADR-0021 |

## 9. Phi chức năng

| Mã | Yêu cầu |
|---|---|
| NFR-01 | Chịu được 1000 người dùng đồng thời trong đợt đăng ký, 80–90% là đọc. |
| NFR-02 | p95 thời gian phản hồi < 500 ms và 0 lỗi 5xx ở bài k6 1000 VU. |
| NFR-03 | Tính đúng dưới tranh chấp: không bao giờ vượt sĩ số, vượt tín chỉ tối đa, trùng lịch hay trùng môn trong một phiếu, dù sinh viên gửi song song bao nhiêu request (xem [ADR-0005](./adr/0005-chien-luoc-dong-thoi-khi-dang-ky.md)). |
| NFR-04 | Request ghi quan trọng (đăng ký, huỷ, thu tiền) có khoá chống lặp: gửi lại cùng khoá trả cùng kết quả. Riêng đăng ký và huỷ, lỗi tạm thời (5xx, 429) không được lưu, nên gửi lại cùng khoá sẽ xử lý lại. |
| NFR-05 | Giới hạn tần suất theo sinh viên cho API đăng ký, và theo tài khoản/IP cho đăng nhập. |
| NFR-06 | Giao diện sinh viên mobile-first: rộng tối thiểu 360 px, không cuộn ngang, vùng chạm ≥ 44 px. QR có nút lưu ảnh, và các nút sao chép số tài khoản, số tiền, nội dung chuyển khoản. |
| NFR-07 | Giao diện nhân viên desktop-first nhưng dùng được trên di động. Bảng rộng cuộn ngang trong khung riêng của bảng. |
| NFR-08 | Mật khẩu băm argon2id. Session opaque lưu Redis, cookie `httpOnly; Secure; SameSite=Lax`, hết hạn tuyệt đối sau 8 giờ. Đổi mật khẩu bắt buộc ở lần đăng nhập đầu. Thao tác tài chính của Phòng Tài vụ có thêm CSRF token. |
| NFR-09 | Log JSON có request id và correlation id. `/metrics` cho Prometheus, có dashboard Grafana. |
| NFR-10 | Nhật ký kiểm toán và sổ cái chỉ ghi thêm, không có API sửa hay xoá. |
| NFR-11 | Mọi thao tác ghi thành công trên web hiện Sonner xanh. Lỗi mạng hoặc lỗi tạm thời hiện Sonner có hành động Thử lại. Lỗi máy chủ 500 hiện Sonner lỗi và giữ nguyên trang. Lỗi nhập liệu hoặc lỗi ràng buộc theo trường hiển thị ngay trên form. Lỗi nghiệp vụ, quyền, phiên đăng nhập hoặc import có hành động riêng. Dữ liệu người dùng đang nhập được giữ nguyên khi có thể. Đăng ký học phần áp dụng thêm DK-18. Không có SMS. | ADR-0032 |
| NFR-12 | Hệ thống hỗ trợ xuất BM6 (PDF), BM7 (Excel, PDF) và danh sách lớp (Excel). Thời khoá biểu dạng lưới tuần. |
| NFR-13 | Logo UIT chính thức được dùng ở định dạng SVG thống nhất trong login và app shell. Không cho thay logo từ giao diện. | Biên bản họp, ADR-0034 |
| NFR-14 | Lỗi đăng nhập hiển thị ngay trên form và giữ mã tài khoản đã nhập. Sai thông tin không mở dialog. Bị giới hạn thử hiển thị thời gian chờ; tài khoản cần đổi mật khẩu chuyển sang trang đổi mật khẩu. | ADR-0032 |

## 10. Tham số mặc định

Tham số nghiệp vụ do phòng ban phụ trách đổi trên giao diện. Thay đổi không hồi tố.

| Tham số | Mặc định | Người đổi |
|---|---|---|
| Tín chỉ tối thiểu / tối đa mỗi học kỳ chính | 14 / 24 | Phòng Đào tạo |
| Tín chỉ tối đa học kỳ hè | 12 | Phòng Đào tạo |
| Đối tượng ưu tiên (tỉ lệ giảm) | theo seed | Phòng Đào tạo |
| Tín chỉ của môn mở | theo thời khoá biểu | Phòng Đào tạo |
| Hạn đóng học phí của học kỳ | theo học kỳ | Phòng Đào tạo |
| Đơn giá tín chỉ LT / TH | 27.000đ / 37.000đ | Phòng Tài vụ |
| Bảng phí của (khoá, hệ) | theo seed | Phòng Tài vụ |
| Tài khoản nhận học phí | theo biến môi trường triển khai | Vận hành hệ thống |

Tham số kỹ thuật và ngưỡng Đạt là cấu hình triển khai (biến môi trường hoặc seed), không đổi trên giao diện.

| Tham số | Mặc định |
|---|---|
| Ngưỡng Đạt | 5,0 |
| Chu kỳ polling trang đăng ký | 5 giây |
| TTL cache danh sách lớp và chỗ còn | vài giây (mặc định 3 giây) |
| TTL khoá chống lặp | 24 giờ |
| Thời hạn session | 8 giờ tuyệt đối |
| Timeout / maxWait transaction đăng ký | 5 giây / 2 giây |
