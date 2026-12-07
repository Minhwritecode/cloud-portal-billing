# Checklist hoàn thành dự án

Mục đã đánh dấu có code trong repo, kết quả test local hoặc kết quả demo đã ghi nhận. Với mỗi mục tích hợp, đính kèm PR, kết quả chạy hoặc ảnh demo khi nghiệm thu.

## Phase 1 — Demo giữa kỳ

- [x] Chạy script trên Ubuntu VM, xác thực với Keystone và đọc tài nguyên qua Python SDK. Kết quả đã ghi nhận là `PHASE 1 RESULT: PASS`.
- [x] Có image CirrOS, flavor và các network `shared`, `public`, `private` trong môi trường demo.
- [x] Có [runbook demo giữa kỳ](../README.md#kịch-bản-demo-giữa-kỳ-bằng-mac-và-utm-ubuntu).
- [ ] Xác nhận lại kết nối từ một máy thành viên bằng named cloud `portal`. Đây là việc bàn giao lab cho Phase 2.

## Phase 2 SDK

- [x] Có hàm mở kết nối SDK theo named cloud và script demo đọc tài nguyên chạy độc lập.
- [ ] Thống nhất đầu vào, kiểu dữ liệu trả về, trạng thái VM và lỗi giữa SDK, web và billing.
- [ ] Nạp và kiểm tra cấu hình `OPENSTACK_MODE`, `OPENSTACK_CLOUD` khi khởi động Flask.
- [ ] Làm bản `mock` có danh mục tài nguyên, VM mẫu và thay đổi trạng thái để web và billing phát triển song song.
- [ ] Làm bản `real` để liệt kê image, flavor, network và VM, xem chi tiết, tạo, bật, tắt và xóa VM.
- [ ] Xử lý lỗi xác thực, quyền, tài nguyên không tồn tại, lỗi API và timeout.
- [ ] Trên DevStack, dùng tài khoản theo project để chạy bằng SDK một vòng tạo → `ACTIVE` → tắt → `SHUTOFF` → bật → `ACTIVE` → xóa. Lưu ID VM và xác nhận guest boot bằng console log. Nếu lab có đường SSH, ghi lại kết quả SSH.

## Phase 3 Portal

- [x] Flask có `GET /health`. Bài test `python -m pytest -q` đã pass ở lần rà repo.
- [ ] Chốt cơ chế đăng nhập và ánh xạ tài khoản portal với phạm vi VM trong OpenStack.
- [ ] Làm đăng nhập, đăng xuất và kiểm tra quyền tại backend cho mỗi thao tác VM.
- [ ] Làm danh sách, trang chi tiết VM và hiển thị trạng thái.
- [ ] Làm form tạo VM. Lấy image, flavor và network từ SDK, kiểm tra dữ liệu nhập và hiển thị lỗi.
- [ ] Thêm thao tác bật, tắt và xóa VM. Hiển thị trạng thái trong lúc OpenStack xử lý.
- [ ] Test bằng hai tài khoản. Kiểm tra danh sách, URL chi tiết và thao tác trực tiếp bằng ID VM ngoài phạm vi.
- [ ] Chạy luồng quản lý VM với `mock` rồi với DevStack. Đối chiếu VM và trạng thái trên Horizon.

## Phase 4 Billing

- [x] Có lệnh chạy thử một chu kỳ worker. Hiện worker in thông báo mẫu.
- [ ] Chốt đơn giá, tỷ lệ phí khi `SHUTOFF`, chu kỳ và cách làm tròn thời gian. Tính phí `ACTIVE`, bỏ qua `BUILD` và `ERROR`.
- [ ] Tạo bảng giao dịch theo project, VM và kỳ tính phí. Dùng ràng buộc duy nhất trong DB để tránh tạo trùng khi chạy lại hoặc chạy đồng thời.
- [ ] Viết worker lấy dữ liệu qua SDK, tính phí và lưu giao dịch. Đọc cấu hình DB và khoảng chạy worker.
- [ ] Test bốn trạng thái, chuyển trạng thái giữa hai kỳ và chạy lại cùng một kỳ.
- [ ] Thêm màn hình tổng phí và lịch sử giao dịch trong phạm vi project để demo trên web.

## Nghiệm thu và bàn giao

- [ ] Chạy cài đặt và test từ bản clone sạch. Kiểm tra hướng dẫn cho cả `mock` và `real` sau khi hai chế độ đã nối vào Flask.
- [ ] Chạy test tự động cho SDK giả lập, luồng tạo VM, phân quyền hai tài khoản và chống ghi trùng phí.
- [ ] Chạy demo đăng nhập → tạo VM → thấy `ACTIVE` → đối chiếu Horizon → xem phí → tắt/xóa VM. Đối chiếu phí trên web với giao dịch đã lưu.
- [ ] Lưu bằng chứng nghiệm thu, chuẩn bị kịch bản hoặc video dự phòng và dọn tài nguyên thử.

Xem [phân công cho nhóm 3–4 người](../README.md#việc-tiếp-theo-và-phân-công) và [checklist vận hành DevStack](phase-0-checklist.md).
