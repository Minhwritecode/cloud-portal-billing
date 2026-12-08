![StrataCloud Billing — Cổng VPS tự phục vụ trên OpenStack](docs/demo/portal/cover.png)

# StrataCloud Billing

Cổng VPS tự phục vụ cho doanh nghiệp vừa và nhỏ. Khách hàng chọn cấu hình, tạo máy ảo và theo dõi phí trong project của mình. Nhà vận hành có thể lấy UUID từ một dòng phí để tìm đúng máy trong OpenStack Horizon.

**[Xem demo bảy màn hình](docs/demo/portal/portal-tour.mp4)** · **[Chạy thử](#chay-thu)** · **[Giải pháp cho doanh nghiệp](docs/commercial.md)** · **[Bảng giá lab](docs/commercial.md#gia-demo)**

## Một VM đi qua portal như thế nào?

| Ở portal | Trong hạ tầng |
| --- | --- |
| **Chọn và tạo máy.** Người dùng đặt tên, chọn image, flavor và mạng trong project. | Flask tra danh mục qua OpenStack SDK. Nova tạo VM từ image của Glance và kết nối mạng Neutron. |
| **Kiểm tra và vận hành.** Tab **Máy ảo** hiển thị UUID, IP, trạng thái, chi tiết và console log. | Yêu cầu bật, tắt hoặc xóa đi đến Nova. Cùng UUID có thể được tra cứu trên Horizon. |
| **Đối chiếu phí.** Tab **Lịch sử phí** hiển thị từng kỳ UTC cùng tiền compute, storage và network. | Worker lấy mẫu trạng thái và ghi vào SQLite. Khóa duy nhất theo project, UUID và kỳ cho phép chạy lại mà giữ nguyên khoản đã ghi. |

### Demo trên Ubuntu UTM

[![Giao diện tổng quan tài chính và các tab dịch vụ trong lần quay DevStack](docs/demo/portal/overview.png)](docs/demo/portal/portal-tour.mp4)

| Xem | Nội dung |
| --- | --- |
| [Tham quan portal · 1 phút 42 giây](docs/demo/portal/portal-tour.mp4) | Tạo VM thật, xem sổ phí từ 0:38, thử các phân hệ thương mại từ 0:43 và đối chiếu Horizon từ 1:26. |
| [GNOME Terminal · 1 phút 15 giây](docs/demo/portal/ubuntu-terminal.mp4) | Dấu nhắc của máy Ubuntu UTM, UUID đọc từ Nova, hai lần chạy worker trong cùng kỳ và kết quả kiểm tra sau khi bật lại VM. |
| [Vòng đời VM đến bước xóa · MP4](docs/demo/lab/stratacloud-demo.mp4) | Lần nghiệm thu trước trên một VM thử riêng, gồm tạo, tắt, đối chiếu, bật và xóa. |

**Theo dấu một giao dịch.** Trong lần quay mới, portal cấp máy `sme-web-1cc032`. Khi worker quan sát máy ở trạng thái `ACTIVE`, flavor `m1.tiny` phát sinh 1.200 đ compute. Mở ảnh lịch sử phí rồi so UUID với ảnh Horizon hoặc terminal. Hai video mới có chú thích tiếng Việt và một số cảnh được tăng tốc. [Form cấp VPS](docs/demo/portal/create.png) · [Máy đã cấp](docs/demo/portal/active.png) · [Dòng phí](docs/demo/portal/billing.png) · [Horizon](docs/demo/portal/horizon.png) · [Terminal](docs/demo/portal/terminal.png)

### Các màn hình thương mại

Bốn màn hình dưới đây dùng dữ liệu mô phỏng lưu theo project. Chúng cho phép thử quy trình từ chứng từ và kho đến báo cáo và chính sách ngân sách. Các khoản mẫu trong giao diện chưa đi qua ngân hàng hoặc cổng thanh toán.

| Hóa đơn và thanh toán | Kho tài nguyên |
| --- | --- |
| [![Danh sách hóa đơn mẫu vừa lập từ phí của project](docs/demo/portal/invoices.png)](docs/demo/portal/invoices.png) | [![Kho mô phỏng sau thao tác xuất hai đơn vị vCPU](docs/demo/portal/inventory.png)](docs/demo/portal/inventory.png) |
| Khoản phí 1.200 đ xuất hiện trên chứng từ mẫu với tổng 1.296 đ sau thuế giả lập 8%. | Xuất 2 vCPU từ kho mẫu và ghi nhận tồn kho giảm từ 64 xuống 62. |

| Báo cáo | Tự động hóa |
| --- | --- |
| [![Lịch báo cáo và bản xuất theo yêu cầu](docs/demo/portal/reports.png)](docs/demo/portal/reports.png) | [![Màn hình cấu hình ngưỡng cảnh báo ngân sách](docs/demo/portal/automation.png)](docs/demo/portal/automation.png) |
| Tạo lịch mẫu và bấm **Chạy ngay** để tạo báo cáo. | Lưu ngưỡng và môi trường áp dụng cho chính sách mẫu. |

## Công nghệ và kiến trúc

| Lớp | Công nghệ | Vai trò |
| --- | --- | --- |
| Web | React 19, TypeScript, Vite, Tailwind CSS | Bảy màn hình dùng chung phiên đăng nhập. [Mã giao diện](stratacloud-billing/src/App.tsx) |
| API | Python, Flask, OpenStack SDK | Tra tài khoản và project ở server, kiểm tra yêu cầu, lấy danh mục và gửi lệnh cho hạ tầng. [API](app/portal.py) · [Adapter SDK](openstack_client/portal.py) |
| Hạ tầng lab | OpenStack DevStack trên Ubuntu UTM | Keystone cấp token theo project, Nova quản lý VM, Glance cung cấp image, Neutron quản lý mạng và Cinder cung cấp thông tin volume. Horizon dùng để đối chiếu. |
| Tính cước | Worker Python, SQLite | Lưu sổ giao dịch theo giờ UTC và giữ lịch sử sau khi xóa VM. [Worker](billing/worker.py) · [Schema](database/storage.py) |
| Kiểm chứng | pytest, Node.js Test Runner, Selenium, FFmpeg | Kiểm tra phạm vi project, công thức billing và ghi lại thao tác trên ứng dụng đang chạy. [Kết quả nghiệm thu](docs/test-plan.md) |

**Một giờ được tính như thế nào?** Worker có thể quét mỗi 60 giây. Trạng thái tính được phí mà nó quan sát đầu tiên trong giờ UTC quyết định khoản phí cho giờ đó. Compute của `m1.tiny` là 1.200 đ khi `ACTIVE` hoặc 240 đ khi `SHUTOFF`. Volume gắn vào máy và floating IP được cộng riêng. `BUILD` và `ERROR` được bỏ qua. Đo thời lượng từng trạng thái, kiểm tra số dư trước cấp phát, thu tiền và xuất hóa đơn tự động là các mốc phát triển thương mại. [Quy tắc và ví dụ tính phí](docs/commercial.md#gia-demo)

<a id="chay-thu"></a>

## Chạy thử trên máy

Cần Python 3.12, Node.js từ 22.12 và npm. Tại thư mục gốc của repo, tạo môi trường, build React rồi tạo tài khoản trong một project mô phỏng. Lệnh `add-user` sẽ hỏi mật khẩu.

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
npm --prefix stratacloud-billing ci
npm --prefix stratacloud-billing run build
export OPENSTACK_MODE=mock
flask --app run add-user alice --project team-a
python run.py
```

Mở [portal local](http://127.0.0.1:8000), đăng nhập và chọn **Máy ảo → Tạo VM**. Sau khi máy chuyển sang `ACTIVE`, chạy các lệnh sau ở terminal thứ hai, cũng từ thư mục gốc.

```bash
source .venv/bin/activate
export OPENSTACK_MODE=mock
python -m billing.worker
python -m billing.worker
```

Chọn **Lịch sử phí → Làm mới**. Với một VM mới và hai lượt quét trong cùng giờ, lần đầu ghi một giao dịch và lần sau ghi thêm 0. Dùng `python -m billing.worker --loop` để quét liên tục. [Cấu hình DevStack thật, hai tài khoản và cách quay lại demo](docs/setup.md)

## Tài liệu của đề tài

Case study nghiên cứu mô hình nhà cung cấp VPS cho SME, với hai luồng nghiệm thu là cấp phát máy tự phục vụ và đối soát chi phí. Các bài SSH qua floating IP, kết nối từ máy thành viên và phục hồi bản sao lưu lab còn nằm trong checklist bàn giao.

[Thiết lập hạ tầng](docs/phase-0-setup.md) · [Runbook Ubuntu/UTM](docs/runbook.md) · [Checklist kiểm thử](docs/test-plan.md) · [Checklist bàn giao](docs/phase-0-checklist.md) · [Lộ trình thương mại](docs/commercial.md)
