# Checklist hạ tầng DevStack

**Phase 1 đã hoàn thành theo mốc demo giữa kỳ.** Các mục mở bên dưới dùng để bàn giao lab và xác minh vòng đời VM cho Phase 2. Đính kèm kết quả lệnh, ảnh Horizon hoặc video khi xác nhận một mục.

## Ubuntu VM và cấu hình lab

- [x] Có Ubuntu VM chạy DevStack phục vụ demo. [Runbook hiện tại](runbook.md#kịch-bản-demo-giữa-kỳ-bằng-mac-và-utm-ubuntu) ghi UTM và [hướng dẫn dựng lab](phase-0-setup.md) dùng VMware Fusion.
- [ ] Ghi cấu hình thực tế của máy demo, gồm hypervisor, phiên bản Ubuntu, nhánh DevStack, CPU, RAM và dung lượng đĩa.
- [ ] Ghi chế độ mạng và IP ổn định của Ubuntu VM. Kiểm tra SSH từ máy phát triển.
- [ ] Kiểm tra khả năng chạy VM lồng nhau, quyền `sudo` của user `stack` và kết quả `scripts/verify-host.sh`.
- [ ] Xác nhận vị trí `local.conf` trong VM, lưu log cài đặt nếu còn và kiểm tra bản snapshot hoặc bản sao lưu lab.

## Demo kết nối đã ghi nhận

- [x] Xác thực Keystone thành công bằng CLI và Python SDK.
- [x] Có compute service và Neutron OVN agents đang hoạt động trong lần demo.
- [x] Đọc được image CirrOS, flavor, network và danh sách server.
- [x] Kết quả `PHASE 1 RESULT: PASS` đã được ghi nhận trong [README](test-plan.md#phase-1--demo-giữa-kỳ).

## Bàn giao cho nhóm và tích hợp Phase 2

- [ ] Chạy lại từ máy một thành viên với cloud `portal`, file `clouds.yaml` đặt riêng và quyền `600`.
- [x] Kiểm tra Horizon từ máy demo. Chọn image, flavor và network khả dụng cho bài test VM.
- [x] Chuẩn bị hai tài khoản có phạm vi project để chạy kiểm thử phân quyền.
- [x] Tạo VM thử, xác nhận `ACTIVE` và guest boot bằng console log. Kiểm tra SSH nếu bài test cần SSH và lab có đường kết nối phù hợp.
- [x] Lưu UUID, kết quả đối chiếu và kết quả dọn VM trong [biên bản chạy trên lab](test-plan.md#kết-quả-chạy-trên-lab-ngày-07122026).

Theo dõi phần ứng dụng và tiêu chí tích hợp trong [checklist hoàn thành dự án](test-plan.md).
