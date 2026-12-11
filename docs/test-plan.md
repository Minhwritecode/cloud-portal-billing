# Checklist hoàn thành dự án

Mục đã đánh dấu có code trong repo, kết quả test local hoặc kết quả demo đã ghi nhận. Với mỗi mục tích hợp, đính kèm PR, kết quả chạy hoặc ảnh demo khi nghiệm thu.

Các mục đã hoàn thành bên dưới áp dụng cho bản demo tính phí theo giờ. Nghiệm thu cuối kỳ trong đề cương còn yêu cầu ví khách hàng, đo thời gian sử dụng, tính cước theo phút hoặc giây và chặn tạo VM khi số dư không đủ.

## Nghiệm thu giao diện hợp nhất

- DevStack thật (11/12/2026): đăng nhập portal theo project `faa8c88b62dd4b9e8051fefd0d0bbc0a`, tạo `sme-web-0355c2`, UUID `15534bec-5f34-4e56-ad61-ab426591be83`, rồi xác nhận cùng UUID trong Horizon ở `SHUTOFF` và bật lại thành `ACTIVE`. [VM](demo/devstack-real/vm.json) · [Portal](demo/devstack-real/active.png) · [Horizon](demo/devstack-real/horizon.png)
- Billing real: hai kỳ UTC có compute `1.200 đ` mỗi kỳ; hai lần chạy lại worker trả `0 giao dịch mới`, giữ một dòng duy nhất cho mỗi project–VM–kỳ. Hóa đơn `SC-DAC0C4E8` lấy đúng hai dòng ledger, subtotal `2.400 đ`, VAT mẫu `192 đ`, total `2.592 đ`; CSV đã tải từ UI. [Lịch sử phí](demo/devstack-real/billing.png) · [Chi tiết](demo/devstack-real/invoice-detail.png) · [CSV](demo/devstack-real/demo-invoice.csv) · [Stdout worker](demo/devstack-real/ubuntu-terminal.txt)
- Kiểm tra cô lập: tài khoản ở project `devstack` không thấy VM mới của project `devstack-alt` qua danh sách và API chi tiết.
- [Video walkthrough portal](demo/devstack-real/portal-devstack.mp4) và [video terminal](demo/devstack-real/ubuntu-terminal.mp4) được dựng từ ảnh browser/đầu ra lệnh đã thu. Session Ubuntu UTM dùng GNOME Wayland, không cho script chụp desktop trực tiếp.

- Đọc danh mục thật qua adapter của portal với named cloud `devstack`: 1 image, 12 flavor, 3 mạng. SDK trả đủ vCPU, RAM và disk cho 12 flavor. Lần kiểm tra này chỉ đọc danh mục.

- Firefox trên desktop: tự đăng ký project mock, tạo VM, mở danh mục OpenStack, xem bảng giá và thời gian quan sát. Lập hóa đơn tháng với 1.200 đ compute và tổng 1.296 đ sau thuế mẫu. Trên viewport 390 px, mở menu và xem usage của cùng VM.
- Kiểm thử Flask với SQLite tạm: hai project riêng, hai yêu cầu lập hóa đơn đồng thời chỉ cấp một chứng từ, phí tháng kế tiếp được tách riêng, thanh toán bằng ví chỉ trừ một lần. Đơn giá mới áp dụng từ đúng giờ hiệu lực. Đăng ký công khai chỉ hoạt động ở chế độ mock.
- Build React/TypeScript thành công. 8 bài test Python và 9 bài test TypeScript đạt. [Ảnh tổng quan](demo/workspace/overview.png) · [Video thao tác trong chế độ mock](demo/workspace/project-tour.mp4)

## Phase 1 — Demo giữa kỳ

- [x] Chạy script trên Ubuntu VM, xác thực với Keystone và đọc tài nguyên qua Python SDK. Kết quả đã ghi nhận là `PHASE 1 RESULT: PASS`.
- [x] Có image CirrOS, flavor và các network `shared`, `public`, `private` trong môi trường demo.
- [x] Có [runbook demo giữa kỳ](runbook.md#kịch-bản-demo-giữa-kỳ-bằng-mac-và-utm-ubuntu).
- [ ] Xác nhận lại kết nối từ một máy thành viên bằng named cloud `portal`. Đây là việc bàn giao lab cho Phase 2.

## Phase 2 SDK

- [x] Có hàm mở kết nối SDK theo named cloud và script demo đọc tài nguyên chạy độc lập.
- [x] Ghi hợp đồng dữ liệu VM, danh mục, thao tác và lỗi cho React, Flask và worker trong [hướng dẫn tích hợp](setup.md#hợp-đồng-api).
- [x] Flask nạp cấu hình từ môi trường hoặc `.env`, kiểm tra mode khi khởi động và xác thực named cloud khi thêm tài khoản real.
- [x] Backend `mock` có danh mục mẫu, tạo VM trong SQLite và hỗ trợ bật, tắt, xóa VM. Mỗi project mới có danh sách VM trống.
- [x] Làm bản `real` để liệt kê image, flavor, network và VM, xem chi tiết, tạo, bật, tắt và xóa VM.
- [x] Xử lý lỗi xác thực, quyền, tài nguyên không tồn tại, lỗi API và timeout.
- [x] Trên DevStack, dùng tài khoản theo project để chạy bằng SDK một vòng tạo → `ACTIVE` → tắt → `SHUTOFF` → bật → `ACTIVE` → xóa. Lưu ID VM và xác nhận guest boot bằng console log. Nếu lab có đường SSH, ghi lại kết quả SSH.

## Phase 3 Portal

- [x] Flask có `GET /health`. Bài test `python -m pytest -q` đã pass ở lần rà repo.
- [x] Chốt cơ chế đăng nhập và ánh xạ tài khoản portal với phạm vi VM trong OpenStack.
- [x] Làm đăng nhập, đăng xuất và kiểm tra quyền tại backend cho mỗi thao tác VM.
- [x] Làm danh sách, trang chi tiết VM và hiển thị trạng thái.
- [x] Làm form tạo VM. Lấy image, flavor và network từ SDK, kiểm tra dữ liệu nhập và hiển thị lỗi.
- [x] Thêm thao tác bật, tắt và xóa VM. Hiển thị trạng thái trong lúc OpenStack xử lý.
- [x] Test bằng hai tài khoản. Kiểm tra danh sách, URL chi tiết và thao tác trực tiếp bằng ID VM ngoài phạm vi.
- [x] Chạy luồng quản lý VM với `mock` rồi với DevStack. Đối chiếu VM và trạng thái trên Horizon.

## Phase 4 Billing

- [x] Worker Python hỗ trợ một lần quét hoặc chạy liên tục. Mỗi lần quét ghi giao dịch SQLite theo giờ UTC.
- [x] Chốt đơn giá, tỷ lệ phí khi `SHUTOFF`, chu kỳ và cách làm tròn thời gian. Tính phí `ACTIVE`, bỏ qua `BUILD` và `ERROR`.
- [x] Tạo bảng giao dịch theo project, VM và kỳ tính phí. Dùng ràng buộc duy nhất trong DB để tránh tạo trùng khi chạy lại hoặc chạy đồng thời.
- [x] Viết worker lấy dữ liệu qua SDK, tính phí và lưu giao dịch. Đọc cấu hình DB và khoảng chạy worker.
- [x] Test bốn trạng thái, chuyển trạng thái giữa hai kỳ và chạy lại cùng một kỳ.
- [x] Thêm màn hình tổng phí và lịch sử giao dịch trong phạm vi project để demo trên web.

## Nghiệm thu và bàn giao

- [ ] Chạy cài đặt và test từ bản clone sạch. Kiểm tra hướng dẫn cho cả `mock` và `real` sau khi hai chế độ đã nối vào Flask.
- [x] Chạy test tự động cho SDK giả lập, luồng tạo VM, phân quyền hai tài khoản và chống ghi trùng phí.
- [x] Chạy demo đăng nhập → tạo VM → thấy `ACTIVE` → đối chiếu Horizon → xem phí → tắt/xóa VM. Đối chiếu phí trên web với giao dịch đã lưu.
- [x] Lưu bằng chứng nghiệm thu, chuẩn bị kịch bản hoặc video dự phòng và dọn tài nguyên thử.

## Kết quả chạy trên lab ngày 07/12/2026

| Kiểm tra | Kết quả quan sát |
| --- | --- |
| Đối chiếu Horizon và guest boot | VM CirrOS `a7898deb-b946-4982-88fc-0b3ec410915a` có cùng UUID và trạng thái ACTIVE trên React và Horizon. Console có dấu hiệu CirrOS đã khởi động. VM đã được dọn. |
| Vòng đời VM qua React | Tạo `strata-accept-c3d9855839` trên network private, flavor m1.tiny. React và Nova cùng báo ACTIVE → SHUTOFF → ACTIVE cho UUID `7cf06d7a-44d6-41c5-a95e-d0713b68d8e8`. Sau khi xóa từ React, danh sách cập nhật và SDK xác nhận Nova không còn UUID này. |
| Phân quyền | Tài khoản ở project thứ hai có danh sách riêng. Với UUID của project thứ nhất, đọc chi tiết, đọc console và các thao tác bật, tắt, xóa trả HTTP 404. Lịch sử phí project thứ hai trống. |
| Đối chiếu phí | Web hiển thị 1.200 đồng cho VM m1.tiny đang ACTIVE. SQLite lưu 1.200 đồng compute, 0 đồng storage và 0 đồng network. Chạy worker lần hai trong cùng giờ ghi thêm 0 dòng. DB nghiệm thu là DB tạm. |
| Chạy React ở chế độ mock | Hai tài khoản thuộc hai project. Tạo, tắt, bật, xem phí 1.200 đồng và xóa VM đều thành công với SQLite tạm. |
| Build và test | Build React thành công. 6 test Python và 9 test TypeScript đạt. |

### Bằng chứng ghi hình trên Ubuntu UTM

- React tạo VM `sme-web-394ddf` với UUID `cf52e858-22ac-406c-9687-24307ba7e626`. Nova báo ACTIVE, Horizon hiển thị SHUTOFF sau lệnh tắt. Lịch sử phí và worker ghi một giao dịch 1.200 đồng. Portal hiển thị DELETED trong cảnh cuối và SDK đã xác nhận UUID biến mất. [Video portal](demo/lab/stratacloud-demo.mp4)
- GNOME Terminal dùng VM thử riêng `sme-cli-8b59c8`, UUID `1a087d51-8f64-4596-9303-1c027f13a854`. Ba cảnh đầu ghi danh mục, cấp phát và hai lần chạy worker. Sau một lần gián đoạn, bộ quay tiếp tục từ SHUTOFF trên cùng UUID. [Video terminal](demo/lab/ubuntu-terminal.mp4)

Kịch bản trình diễn gồm các bước tạo VM, đối chiếu Horizon, xem phí, bật/tắt và dọn VM trong [hướng dẫn chạy lab](setup.md#demo-devstack-ubuntu).

Xem [phân công cho nhóm 3–4 người](runbook.md#việc-tiếp-theo-và-phân-công) và [checklist vận hành DevStack](phase-0-checklist.md).
