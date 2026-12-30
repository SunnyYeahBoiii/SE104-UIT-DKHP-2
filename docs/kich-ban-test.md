# Kịch bản test thủ công — DKHP v2

Kịch bản này dùng cho bản deploy trên máy `sunny`. Các bước và kết quả mong đợi lấy từ bộ e2e Playwright
(`apps/web/e2e/*.e2e.ts`), viết lại thành thao tác bằng tay.

## 0. Chuẩn bị

| Mục | Giá trị |
|---|---|
| URL công khai | https://dkhp.sunnydev.qzz.io |
| URL tailnet | https://100.94.178.42:8092 (cert `tls internal`, trình duyệt sẽ cảnh báo, bấm tiếp tục) |
| Mật khẩu chung | `Dkhp@2026` |
| Đồng hồ demo | **06/01/2027 10:00 (+07)**. Học kỳ 20262 đang trong khung giờ đăng ký |
| Lịch đăng ký 20262 | Đăng ký 28/12/2026 08:00 đến 08/01/2027 17:00. Khung giờ: K17–18 28/12–29/12, K19 30/12–06/01, K20 07/01 |

### Tài khoản

| Tài khoản | Vai trò / tình huống |
|---|---|
| `pdt.hang` | Phòng Đào tạo (Đỗ Thu Hằng) |
| `tv.lan` | Phòng Tài vụ (Ngô Thị Lan) |
| `tv.viet` | Tài vụ + Phòng Đào tạo (Trịnh Quốc Việt), phải chọn vai trò |
| 24520001 | Dự kiến 118.000 đ ở kỳ 20262 trước B02 |
| 24520002 | Con liệt sĩ, giảm 80%, đã đóng đủ |
| 24520003 | Tiên quyết có điều kiện SE100/SE113; dưới tín chỉ tối thiểu kỳ 20261 |
| 24520004 | Thuộc hai nhóm ưu tiên, áp mức 70% |
| 24520005 | Dư 500.000 đ chuyển từ kỳ trước |
| 24520006 | Lớp CS106.P21 đã đầy |
| 24520009 | Học lại IT002 kèm nhóm TH, dự kiến 118.000 đ |
| 24520010 | Đã trượt IT003, chưa đăng ký học lại kỳ hè |
| 24520011 | Quá hạn 5.000.000 đ kỳ 20261 |
| 24520013 | Xem trước khi đổi hệ CQUI → CLC; có lớp không có lịch cố định |
| 24520014 | K19 CLC, lớp tiếng Anh SE104.P23 |
| 23520003 | K18, học cải thiện SE113 |
| 25520001 | K20 CLC, khoá chưa có bảng phí |
| 25520010 | K20, bắt đổi mật khẩu lần đầu. **Chỉ test được một lần** |

### Lưu ý trước khi test

- **Dữ liệu dùng chung.** Thao tác ghi (đăng ký, huỷ, thu tiền, thêm sinh viên…) làm đổi kết quả của người test
  sau. Nên chạy theo thứ tự trong file. Muốn làm lại từ đầu thì seed lại DB trên server.
- **25520010** sau khi đổi mật khẩu sẽ không còn dùng `Dkhp@2026` nữa.
- Case có dấu 📱 thì test ở màn hẹp 360px (DevTools → Device toolbar).
- Cột **KQ**: ghi `Đạt` / `Lỗi` kèm ghi chú.

---

## A. Đăng nhập, phiên, phân quyền

| ID | Tài khoản | Bước | Kết quả mong đợi | KQ |
|---|---|---|---|---|
| A01 | — | Mở `/student` khi chưa đăng nhập | Chuyển sang `/login?returnTo=%2Fstudent` | |
| A02 | 24520001 | Ở `/login` nhập "MSSV hoặc mã cán bộ", "Mật khẩu", bấm **Đăng nhập** | Vào `/student`, heading "Trang chủ" | |
| A03 | 24520001 | Đăng nhập sai mật khẩu | Báo lỗi, vẫn ở `/login`, không lộ là sai MSSV hay sai mật khẩu | |
| A04 | 25520010 | Đăng nhập | Bị chuyển sang `/change-password`. Có các ô "Mật khẩu hiện tại", "Mật khẩu mới", "Xác nhận mật khẩu mới" | |
| A05 | 25520010 | Thử vào `/student` trước khi đổi | Vẫn bị đẩy về `/change-password` | |
| A06 | 25520010 | Điền mật khẩu mới, bấm **Lưu mật khẩu** | Vào `/student`, heading "Trang chủ". Đăng xuất rồi đăng nhập lại bằng mật khẩu mới được | |
| A07 | `tv.viet` | Đăng nhập | Vào `/select-role`, có nút "Phòng Tài vụ" và "Phòng Đào tạo" | |
| A08 | `tv.viet` | Chọn "Phòng Tài vụ", rồi đổi bằng select **Chuyển vai trò** sang Phòng Đào tạo | Menu đổi sang menu Phòng Đào tạo, không phải đăng nhập lại | |
| A09 | `tv.viet` (đang ở Tài vụ) | Mở `/staff/groups` hoặc trang chỉ dành cho Phòng Đào tạo | Chuyển `/forbidden`, có gợi ý "cũng có vai trò Phòng Đào tạo" | |
| A10 | 24520001 | Mở `/staff` | Chuyển `/forbidden` | |
| A11 | `pdt.hang` | Mở `/student` | Chuyển `/forbidden` | |
| A12 | 24520001 | Đang ở `/student/tuition`, xoá cookie `dkhp_session` (DevTools → Application) rồi F5 | Chuyển `/login?returnTo=%2Fstudent%2Ftuition&reason=expired`, thông báo "Phiên đăng nhập đã kết thúc. Vui lòng đăng nhập lại." Đăng nhập xong quay về đúng `/student/tuition` | |
| A13 | bất kỳ | Bấm **Đăng xuất** rồi bấm Back trên trình duyệt | Không xem lại được trang cũ, về `/login` | |

## B. Sinh viên — Đăng ký học phần

| ID | Tài khoản | Bước | Kết quả mong đợi | KQ |
|---|---|---|---|---|
| B01 📱 | 24520001 | Mở **Đăng ký** (`/student/registration`) | Heading "Đăng ký học phần", thông báo "Bạn đang trong khung giờ đăng ký" | |
| B02 📱 | 24520001 | Bấm "Chọn lớp SE121.P21" và "Chọn lớp CE119.P21.1", rồi bấm **Đăng ký 2 lớp** | Thông báo xanh "Đã đăng ký 2 lớp."; hai lớp hiện trong phiếu đăng ký | |
| B03 📱 | 24520001 | Bấm "Huỷ lớp SE121.P21" → dialog **Huỷ lớp** → **Xác nhận huỷ** | SE121.P21 chuyển sang danh sách đã huỷ | |
| B04 | 24520001 | Bật bộ lọc **Không trùng lịch** | Nút ở trạng thái bật; các lớp trùng giờ với phiếu bị ẩn | |
| B05 | 24520001 | Bấm **In phiếu đăng ký (BM5)** | Mở BM5, có MSSV 24520001 và dòng SE104.P21 | |
| B06 | 24520006 | Tìm lớp CS106.P21 và thử chọn | Lớp báo đầy, không đăng ký được | |
| B07 | 24520003 | Thử đăng ký SE100 / SE113 | Hệ thống kiểm tra tiên quyết; hiện lý do khi chưa đạt hoặc chỉ cho đăng ký có điều kiện | |
| B08 | 24520014 | Xem lớp SE104.P23 | Lớp hiện là lớp tiếng Anh, đăng ký được theo hệ CLC | |
| B09 | 23520003 | Đăng ký SE113 | Ghi nhận là học cải thiện | |
| B10 | 24520001 | Chọn 2 lớp trùng giờ, bấm đăng ký | Báo trùng lịch, lớp trùng không vào phiếu | |
| B11 📱 | 24520001 | Chọn lớp LT IT002.P21 (chỉ có một nhóm TH) | IT002.P22 bị ẩn; nhóm IT002.P21.1 **không** tự được chọn; nút Đăng ký bị khoá và nhắc "Chọn nhóm TH cho IT002.P21." | |
| B12 📱 | 24520001 | Chọn tiếp IT002.P21.1, rồi bấm lại IT002.P21.1 | Lần đầu nút Đăng ký mở; lần sau bỏ chọn cả LT và TH | |
| B13 | 24520001 | Gửi một lượt có lớp vừa đầy và một lớp hợp lệ | Hộp thoại "Đăng ký được 1/2 lớp" liệt kê từng lớp: lớp giữ được chỗ màu xanh, lớp lỗi màu đỏ kèm lối ra | |

## C. Sinh viên — Lịch học

| ID | Tài khoản | Bước | Kết quả mong đợi | KQ |
|---|---|---|---|---|
| C01 📱 | 24520001 | Mở `/student/schedule?scope=registering` | Hiện danh sách buổi học (có SE104.P21), **không** hiện lưới tuần | |
| C02 | 24520001 | Màn desktop, cùng trang | Hiện lưới tuần có cột T2…; có nút in | |
| C03 | 24520001 | Chọn **tuần 2** ở ô chọn tuần | Chỉ còn SE104.P21, không còn SE104.P21.1 | |
| C04 | 24520013 | Mở Lịch học | Có mục "không có lịch cố định" chứa SE121.P21 | |

## D. Sinh viên — Học phí, phiếu thu

| ID | Tài khoản | Bước | Kết quả mong đợi | KQ |
|---|---|---|---|---|
| D01 | 24520001 | Mở **Học phí** kỳ 20262 trước B02 | Dự kiến 118.000 đ cho 3 LT + 1 TH, chưa có QR | |
| D02 | 24520001 | Kiểm tra lại sau B02, rồi sau B03 | Dự kiến 209.000 đ rồi 155.000 đ, chưa có nợ | |
| D03 | 24520011 | Chọn kỳ 20261 | Còn nợ 5.000.000 đ, có QR cho `HP2452001120261` | |
| D04 | 24520011 | Sao chép nội dung chuyển khoản | Hiện trạng thái chờ tiền về | |
| D05 | 24520002 | Chọn kỳ 20261 | Giảm 12.000.000 đ, đã đóng 3.000.000 đ, còn 0 đ | |
| D06 | 24520005 | Chọn kỳ 20262 | Hiện riêng 500.000 đ có từ kỳ trước | |
| D07 | 24520009 | Chọn kỳ 20262 | Chỉ tính cặp IT002/IT002TH còn hiệu lực, dự kiến 118.000 đ | |
| D08 | 24520011 | Chọn kỳ 20261 | Banner quá hạn, hạn 31/10/2026 | |
| D09 | 24520004 | Chọn kỳ 20261 | Một mức giảm 70%, không cộng dồn | |
| D10 | 25520001 | Chọn kỳ 20262 | Chờ bảng phí, không có QR | |
| D11 | 24520002 | Bấm vào một phiếu trong danh sách phiếu thu | Mở "Chi tiết phiếu thu" (BM6), có số tiền bằng chữ, nút tải PDF | |
| D12 | 24520002 | Thêm `?copy=1` vào URL phiếu thu | Hiện chữ "BẢN SAO" | |

## E. Phòng Đào tạo (`pdt.hang`)

| ID | Bước | Kết quả mong đợi | KQ |
|---|---|---|---|
| E01 | Mở **Tổng quan** (`/staff`) | Heading "Tổng quan", dòng thời gian học kỳ, thẻ "Lớp đầy"; việc cần làm có "lớp đã đầy". Cảnh báo thiếu giá dành cho Tài vụ | |
| E02 | **Sinh viên** → **Thêm sinh viên**: điền MSSV mới, Họ tên, Email, Khoá "K20 · 2025", Hệ "CQUI · Chính quy", **Lưu** | Dialog "Mật khẩu ban đầu" hiện **một lần**; nút **Đóng** bị khoá tới khi tick "Tôi đã lưu" | |
| E03 | Đăng xuất, đăng nhập bằng MSSV vừa tạo + mật khẩu tạm | Bị chuyển sang "Đặt mật khẩu mới" | |
| E04 | Đăng nhập lại `pdt.hang`, vào **Sinh viên** (`/staff/students`), gõ `24520001` ở ô "Tìm MSSV hoặc họ tên" + Enter | Mở `/staff/students/24520001`, heading "Nguyễn Minh An"; hồ sơ BM1 và phiếu đăng ký theo học kỳ hiển thị cùng trang | |
| E05 | Ở hồ sơ 24520001, kiểm tra thao tác | Có Sửa hồ sơ và Đặt lại mật khẩu; không có nút Xóa | |
| E06 | Mở hồ sơ sinh viên tạo ở E02 → **Sửa hồ sơ** | MSSV bị khóa; cập nhật được ngày sinh, giới tính, tỉnh/huyện và khoa/ngành | |
| E07 | **Đối tượng ưu tiên và khoá** (`/staff/groups`) | Hai tab "Đối tượng ưu tiên" và "Khoá tuyển sinh". Tab đầu có ô **Học kỳ**, mặc định 20263. Dòng "Con liệt sĩ" có 80%. Đổi sang 20262: thông báo "Đã chốt đối tượng ưu tiên học kỳ 20262 lúc…"; **Thêm đối tượng**, **Sửa**, **Xoá** đều bị khoá | |
| E08 | Kỳ 20263 (chưa chốt): bấm **Sửa** Con liệt sĩ, đổi tỉ lệ thành 75, **Lưu**; đổi ô **Học kỳ** sang 20262 | Ô "Mã" bị khoá; form có ghi chú "Không hồi tố. Chỉ áp cho khoản nợ phát sinh sau khi lưu." Kỳ 20263 hiện 75%, kỳ 20262 vẫn 80%. Nút **Xoá** của Con liệt sĩ bị khoá vì đang có sinh viên | |
| E09 | Tab Khoá tuyển sinh | Có nút Sửa; không có nút Xóa khóa | |
| E10 | Kỳ 20263, **Thêm đối tượng**: Mã mới, Tên "Nhóm thử", Tỉ lệ giảm 30, **Lưu** | Bảng và form không có "Độ ưu tiên". Lưu được; dòng hiện 30%, nằm dưới các đối tượng có tỉ lệ cao hơn, và không có ở kỳ 20262. Xoá đi được | |
| E11 | **Thêm khoá**: Mã mới, Năm nhập học 2027 → Lưu; Sửa thành 2028; Xoá | Thêm/sửa/xoá đều được với khoá chưa có sinh viên | |
| E12 | **Thời khoá biểu và lớp** (`/staff/sections`), kỳ 20263 (Chuẩn bị). Chọn **Nhập thời khoá biểu**, tải `apps/api/test/fixtures/tkb_hk2_2027.xlsx` lên và xác nhận nhập | Ban đầu có 0 môn mở, 0 lớp, 0 buổi học. Sau khi nhập thành công hiện hai tab "Lớp học phần", "Lịch tổng" | |
| E13 | Tab Lớp học phần → **Thêm lớp**: Mã lớp, Sĩ số tối đa 25, **Thêm buổi học**, **Lưu lớp học phần** | Lớp mới hiện trong bảng. Sửa được. **Sửa** → **Đóng lớp** → xác nhận: lớp vẫn còn trong bảng, có nhãn "Đã đóng" và không còn nút Sửa | |
| E14 | Tab **Lịch tổng** | Có ô "Xem lịch tổng theo" (phòng…), cột "Tiết" | |
| E15 | Đổi ô **Học kỳ** sang 20262 (đang Đăng ký) → tab Lớp học phần | Thông báo "Từ giai đoạn Đăng ký chỉ sửa được sĩ số và điền giảng viên, phòng còn trống"; **Thêm lớp** bị khoá | |
| E16 | Kỳ 20262, Sửa lớp CE119.P21.1 | "Mã lớp" bị khoá; "Sĩ số tối đa" và "Giảng viên" sửa được; có nút **Đóng lớp**. Đóng một lớp đang có sinh viên thì lớp chuyển sang mục "Đã huỷ" trên phiếu của sinh viên, kèm lý do | |
| E17 | **Học kỳ và khung giờ** (`/staff/terms`) | Xem được danh sách học kỳ, giai đoạn, khung giờ đăng ký theo nhóm | |
| E18 | **Theo dõi đăng ký** (`/staff/registration`) | Có chữ "Cập nhật N giây trước", tự cập nhật. Bấm mã lớp CE119.P21.1 thì mở form **Sửa lớp** như E16; lưu xong bảng hiện sĩ số mới | |
| E19 | Bấm lọc **Đã đầy** | Có CS106.P21, không có SE104.P21. Lọc theo hệ = CLC thì CS106.P21 biến mất | |
| E20 | Lọc **Tất cả**, sửa "Sĩ số CS106.P21" = 0 | Lỗi ngay trong ô: "Không được nhỏ hơn 1" | |
| E21 | Mở `/staff/sections/SE104.P21?term=20262` (BB01) | Có cột "Hình thức học"; dòng 24520001 ghi "Lần đầu". Bấm **Xuất Excel BB01** tải file `.xlsx` | |
| E22 | Theo dõi đăng ký, Học kỳ = 20261 → tab **Dưới tín chỉ tối thiểu** | Dòng 24520003 có số tín chỉ 3; xuất Excel được | |
| E23 | Kỳ 20263 (Chuẩn bị) → **Thêm lớp** LT, nhập **Sĩ số tối thiểu của cụm** | Lưu được. Nhập lớn hơn sĩ số tối đa thì báo lỗi. Form nhóm TH không có ô này; kỳ 20262 ô bị khoá | |
| E24 | Theo dõi đăng ký kỳ 20262, đồng hồ demo 06/01/2027 | Không có tab "Dưới sĩ số tối thiểu" và không có nút huỷ cụm | |
| E31 | **Chương trình học** (`/staff/curriculum`) → thẻ **Danh sách môn học** | Ô **Học kỳ** mặc định "20263 · Chuẩn bị"; **Thêm môn**, **Sửa** và **Chốt danh sách môn** dùng được dù kỳ 20262 đang Đăng ký. Đổi sang 20262: thông báo "Đã chốt danh sách môn học kỳ 20262 lúc…", **Thêm môn** bị khoá, không có nút **Sửa**. Bấm danh sách tương đương dài (`· +6`) thì hiện ô nổi, các dòng của bảng không xê dịch | |
| E32 | **Đối tượng ưu tiên và khoá**, kỳ 20263 → **Chốt đối tượng ưu tiên** → **Xác nhận chốt** | Trước khi chốt có thông báo "Kỳ 20263 chờ chốt đối tượng ưu tiên để mở đăng ký…". Chốt xong hiện "Đã chốt đối tượng ưu tiên học kỳ 20263.", nút chốt và thông báo chờ biến mất, bảng của kỳ 20263 chỉ để xem. Bản chốt không bỏ được, nên làm ca này sau E08 và E10 | |
| E33 | Kỳ 20263: thêm một môn mã `TEST1`, rồi đổi ô **Học kỳ** sang 20262 và tìm `TEST1` | Môn chỉ có ở kỳ 20263. **Chốt danh sách môn** → **Xác nhận chốt** thì chỉ kỳ 20263 chuyển sang chỉ để xem. Bản chốt không bỏ được, nên làm phần chốt sau cùng | |
| E34 | Thẻ **Chương trình học**: chọn Khoa, Ngành → **Xoá** một chương trình → **Xoá chương trình** | Không còn ô "Phiên bản chương trình". Có hộp xác nhận; **Huỷ** thì giữ nguyên. Xoá xong dòng biến mất, các môn trong thẻ Danh sách môn học còn nguyên | |

Các case sau cần đặt `DKHP_REGISTRATION_NOW=2027-01-10T10:00:00+07:00` rồi khởi động lại API (đã hết Đăng ký, chưa tới
Điều chỉnh). **Huỷ cụm không hoàn tác được**; seed lại DB sau khi test.

| ID | Bước | Kết quả mong đợi | KQ |
|---|---|---|---|
| E25 | Mở **Tổng quan** | Việc cần xử lý có "… cụm lớp chưa đủ sĩ số tối thiểu", bấm vào mở đúng tab | |
| E26 | Tab **Dưới sĩ số tối thiểu** | SE104.P21 ghi "1 / 20" (24520001 có cả LT và TH nhưng tính một lần), kèm sĩ số riêng của từng lớp | |
| E27 | **Huỷ cụm** SE104.P21, để trống lý do | Nút **Xác nhận huỷ cụm** bị khoá | |
| E28 | Nhập lý do → **Xác nhận huỷ cụm** | Thông báo xanh; tab Lớp học phần ghi "Đã đóng" và "Không đủ sĩ số: …" ở cả ba lớp, số đã đăng ký về 0; Theo dõi đăng ký không còn ba lớp này | |
| E29 | 24520001 mở trang Đăng ký → mục **Đã huỷ** | SE104.P21 và SE104.P21.1 kèm lý do; hai lớp không còn trong danh sách đăng ký | |
| E30 | Đặt đồng hồ `2027-01-18T08:00:00+07:00`, mở lại Theo dõi đăng ký | Tab "Dưới sĩ số tối thiểu" biến mất (đã bắt đầu Điều chỉnh) | |

## F. Phòng Tài vụ (`tv.lan`)

| ID | Bước | Kết quả mong đợi | KQ |
|---|---|---|---|
| F01 | **Tổng quan** | Heading "Tổng quan thu học phí"; thẻ "Số tiền phải đóng", "Đã thu" (tách Chuyển khoản), "Số tiền còn lại", "Tỉ lệ đã đóng đủ" (%); biểu đồ thu theo ngày; việc cần làm có "Giao dịch chưa khớp", "Sinh viên còn nợ sau hạn đóng", "thiếu bảng phí" | |
| F02 | **Thu tại quầy** (`/staff/counter`) | Ô tìm được focus sẵn; bấm ra ngoài rồi nhấn `/` thì focus lại | |
| F03 | Nhập `24520011`, chọn kỳ 20261 | Hiện thẻ sinh viên; ô số tiền điền sẵn bằng số nợ | |
| F04 | Sửa số tiền lớn hơn số nợ | Cảnh báo thu thừa; "còn lại" hiện số âm | |
| F05 | Nhấn **Ctrl+Enter** | Mở hộp xác nhận, có số tiền bằng chữ. Nhấn **Esc** thì huỷ, chưa ghi gì | |
| F06 | Ctrl+Enter lần nữa → xác nhận | Có phiếu `PT-…`, tổng ca tăng, bản in A5; **Ctrl+P** in; có nút "In (80 mm)"; **Esc** về form trống | |
| F07 | Đăng nhập 24520011 → Học phí kỳ 20261 | Số còn nợ giảm đúng số vừa thu; phiếu mới có trong danh sách phiếu thu | |
| F08 | **Công nợ sinh viên** (`/staff/debts`): "Mã số sinh viên" = 24520013 → **Xem công nợ** | Sổ cái hiện, chú giải đủ 10 loại dòng; heading có 24520013; có số dư có; **không** có nút Sửa/Xoá/Tạo dòng | |
| F09 | Xem công nợ 24520005 kỳ 20261, bấm số phiếu `PT-20261-…` | Phiếu thu mở trong hộp thoại ngay trên trang, đóng lại vẫn đang xem sinh viên đó. Có liên kết "Giao dịch" | |
| F10 | **Giao dịch ngân hàng** (`/staff/bank`) | Badge trên sidebar = số giao dịch chưa khớp; tab Lịch sử nhận tiền / Chưa khớp / Bỏ qua lọc đúng | |
| F11 | Bấm một giao dịch chưa khớp | Mở drawer: JSON gốc, lịch sử thao tác; **không** có chỗ gán cho sinh viên | |
| F12 | Tab Lịch sử nhận tiền → bấm một giao dịch đã khớp | Dòng trong bảng có MSSV · học kỳ và số phiếu `PT-…`; drawer không có ô nhập lý do bỏ qua | |
| F13 | Giả lập chuyển khoản trên SePay với mã `HP2452001120261` | Khi SePay gửi webhook tới, giao dịch thành đã khớp dù đã quá hạn đóng; công nợ của 24520011 giảm đúng số tiền, thời điểm đóng là thời điểm ngân hàng báo | |
| F14 | Giao dịch chưa khớp → bỏ qua | Nút bỏ qua khoá tới khi nhập lý do; lưu xong hiện lý do và lịch sử `BANK_TRANSACTION_IGNORED` | |
| F17 | **Phiếu thu** (`/staff/receipts`) | Tổng ghi số phiếu. Lọc học kỳ 20261, kênh Chuyển khoản, khoảng ngày 18/08/2026 → tổng số phiếu và số tiền đổi theo bộ lọc. Có dòng "Không có nút huỷ phiếu thu." Bấm vào một dòng thì mở dialog phiếu thu đó, có dấu "BẢN SAO", nút **In (A5)** và **In (80 mm)**; **Esc** đóng dialog, bộ lọc giữ nguyên | |
| F18 | **Bảng phí và tham số** (`/staff/fees`) | K19 CQUI có giá LT 27.000 đ và TH 37.000 đ. Kỳ 20262 đã khóa, K20 CLC chờ bảng phí | |
| F19 | **Thêm bảng phí** | Drawer "Bảng phí", đơn giá LT/TH điền sẵn từ mặc định. Đóng không lưu | |
| F20 | **Lưu đơn giá mặc định** | Hộp xác nhận "Bảng phí đã có không đổi theo." | |
| F21 | Đổi "Số tài khoản" → **Lưu tài khoản nhận** → Xác nhận | Lưu được; lịch sử có dòng "Đổi tài khoản nhận". **Đổi lại số cũ sau khi test** | |
| F22 | **Báo cáo công nợ (BM7)** (`/staff/bm7`) | Chọn kỳ 20261 trước F03. Bảng có dòng TỔNG; ghi chú "Ba con số luôn tính lại từ sổ cái". Lọc theo khoá K19 được | |
| F23 | BM7 → **Xuất Excel** | Tải `.xlsx` | |
| F24 | BM7 → **Xem trước bản in** | A4 ngang, tiêu đề "BÁO CÁO SINH VIÊN CHƯA HOÀN THÀNH HỌC PHÍ", số trang "Trang 1/…", có nút Xuất PDF | |

## G. Liên vai trò (end-to-end)

| ID | Bước | Kết quả mong đợi | KQ |
|---|---|---|---|
| G01 | `pdt.hang` sửa sĩ số một lớp kỳ 20262 → 24520001 vào trang Đăng ký | Sinh viên thấy sĩ số mới | |
| G02 | 24520001 đăng ký thêm lớp kỳ 20262 → `tv.lan` kiểm tra BM7 | Số tiền dự kiến đổi, BM7 chưa có nợ cho kỳ này | |
| G03 | `tv.lan` thử thu học phí 24520009 kỳ 20262 | Kỳ chưa chốt không có trong danh sách thu tại quầy | |
| G04 | `tv.viet` đổi vai trò qua lại khi đang ở trang chi tiết | Không bị văng phiên; trang sai vai trò chuyển `/forbidden` | |

## H. Phi chức năng

| ID | Bước | Kết quả mong đợi | KQ |
|---|---|---|---|
| H01 | Mở các trang sinh viên ở 360px | Không cuộn ngang, nút bấm vừa ngón tay | |
| H02 | Dùng phím Tab đi hết form đăng nhập và form thu tại quầy | Thấy rõ focus, thứ tự hợp lý | |
| H03 | DevTools → Application → Cookies | `dkhp_session` có cờ HttpOnly + Secure; `dkhp_csrf` có Secure | |
| H04 | Tắt mạng (DevTools Offline) rồi chuyển trang | Hiện trang `/offline`, không trắng màn | |
| H05 | Hai tab cùng đăng ký lớp gần đầy | Không vượt sĩ số tối đa | |

---

## Ghi lỗi

| ID case | Tài khoản | URL | Mô tả | Ảnh / request-id |
|---|---|---|---|---|
| | | | | |

Trang `/server-error` có hiện `requestId`. Ghi lại để tra log API trên server:
`tailscale ssh sunny 'journalctl --user -u dkhp-api | grep <requestId>'`.
