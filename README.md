# StrataCloud Billing

Cổng VPS tự phục vụ cho doanh nghiệp vừa và nhỏ. Khách hàng đăng nhập, chọn cấu hình, tạo máy ảo và xem phí sử dụng trong project của mình. Nhà cung cấp vận hành một lab OpenStack trên Ubuntu trong UTM. React gọi Flask, còn Flask dùng Python SDK để thao tác trên hạ tầng thật.

[**Demo React và Horizon (MP4)**](docs/demo/lab/stratacloud-demo.mp4) · [**Lệnh thực hành trong GNOME Terminal (MP4)**](docs/demo/lab/ubuntu-terminal.mp4) · [Chạy dự án](docs/setup.md) · [Kết quả kiểm thử](docs/test-plan.md)

![Portal StrataCloud hiển thị máy ảo đang ACTIVE, địa chỉ IP và UUID do Nova cấp](docs/demo/lab/active.png)

## Từ yêu cầu cấp máy đến giao dịch đầu tiên

| Bước | Khách hàng thấy gì? | Hệ thống thực hiện gì? |
| --- | --- | --- |
| 1. Chọn VPS | Form gồm tên máy, image, flavor, giá mỗi giờ và mạng. | Flask lấy danh mục trong project qua SDK. |
| 2. Tạo máy | VM xuất hiện, sau đó có trạng thái ACTIVE và địa chỉ IP. | Nova cấp máy từ image của Glance và gắn mạng Neutron. React đọc lại trạng thái qua Flask. |
| 3. Xem phí | Mỗi dòng có kỳ UTC, UUID, trạng thái và phí compute, storage, network. | Worker đọc tài nguyên OpenStack và lưu giao dịch trong SQLite. Khóa duy nhất theo project, VM và kỳ giữ cho việc chạy lại không ghi trùng. |
| 4. Tắt, bật và xóa | Khách hàng thao tác ngay trên danh sách VM. | SDK gửi lệnh đến Nova. Có thể đối chiếu cùng UUID trên Horizon rồi kiểm tra VM biến mất sau khi xóa. |

### Cấp phát và đối chiếu

![Form tạo VPS với image CirrOS, flavor m1.tiny và mạng private](docs/demo/lab/create.png)

Video có phụ đề tiếng Việt và đã rút ngắn thời gian chờ cấp phát. Trong lần quay, khách hàng nhấn **Tắt** trên StrataCloud. Horizon hiển thị trạng thái của chính máy đó. UUID là căn cứ đối chiếu giữa hai giao diện.

![Trang chi tiết Horizon xác nhận UUID và trạng thái Shutoff của VM vừa tắt từ portal](docs/demo/lab/horizon.png)

### Tính cước trong bản demo

![Lịch sử phí của project với giao dịch cho VM m1.tiny](docs/demo/lab/billing.png)

Worker mặc định quét mỗi 60 giây. **Đơn vị ghi phí hiện tại là một giờ UTC.** Trạng thái tính phí đầu tiên mà worker quan sát trong giờ quyết định giao dịch của kỳ đó. Với `m1.tiny` không gắn volume hoặc floating IP, mức phí là **1.200 đồng** nếu ACTIVE hoặc **240 đồng** nếu SHUTOFF. BUILD và ERROR được bỏ qua. Lịch sử vẫn tra được sau khi xóa VM. [Bảng giá và hợp đồng API](docs/setup.md)

## Chạy lệnh trực tiếp trên Ubuntu

Clip terminal dùng một VM thử riêng. Trong GNOME Terminal, người trình diễn kiểm tra hạn token Keystone, liệt kê image và network, xem thông số flavor, rồi chạy lệnh tạo, tắt, bật và xóa VM bằng OpenStack CLI. Hai lần gọi worker trong cùng kỳ cho thấy cơ chế chống ghi trùng. Cuối clip là kết quả pytest. [Xem screencast terminal](docs/demo/lab/ubuntu-terminal.mp4)

![GNOME Terminal trên Ubuntu UTM hiển thị dấu nhắc shell, flavor m1.tiny và các mạng OpenStack](docs/demo/lab/terminal.png)

## Mức đáp ứng đề tài

| Hạng mục | Kết quả |
| --- | --- |
| Cổng tự phục vụ kết nối trực tiếp OpenStack | Đã chạy trên DevStack. Người dùng đăng nhập, chọn tài nguyên, quản lý vòng đời VM và xem console. |
| Tách khách hàng theo project | Đã kiểm tra với hai project. Project thứ hai không đọc hoặc thao tác được VM của project thứ nhất bằng UUID. |
| Lịch sử phí bền vững | Đã kiểm tra số tiền trên web với SQLite, chạy lại worker, chạy đồng thời và khởi động lại ứng dụng. |
| Pay-as-you-go theo thời gian thực trong đề cương | Còn phải đo thời lượng từng trạng thái, tính phí theo thời gian đã dùng, cập nhật số dư ví và từ chối cấp máy khi hết tiền. |
| Bàn giao hạ tầng | Demo dùng CirrOS và mạng private. Bài nghiệm thu SSH vào guest qua floating IP, thử từ máy thành viên và xác nhận bản sao lưu lab còn mở. |

## Chạy nhanh với dữ liệu mô phỏng

Dùng Python 3.12, Node.js 22.12 trở lên và npm. Từ thư mục gốc của repo:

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

Mở [portal local](http://127.0.0.1:8000) và đăng nhập bằng mật khẩu vừa đặt. Sau khi tạo VM, mở terminal thứ hai tại thư mục gốc và chạy worker với cùng cấu hình.

```bash
source .venv/bin/activate
export OPENSTACK_MODE=mock
python -m billing.worker
```

## Các thành phần trong repo

| Thành phần | Trách nhiệm |
| --- | --- |
| [React + Vite](stratacloud-billing/src/App.tsx) | Phiên đăng nhập, danh sách VM, form cấp phát và lịch sử phí. |
| [Flask API](app/portal.py) | Xác thực phiên, xác định project và kiểm tra yêu cầu trước khi gọi SDK. |
| [OpenStack client](openstack_client/portal.py) | Danh mục, trạng thái, console và vòng đời VM ở hai chế độ mock và real. |
| [Worker](billing/worker.py) và [SQLite](database/storage.py) | Định giá theo trạng thái, lưu giao dịch và chống ghi trùng. |
| [Bộ quay demo](scripts/record_lab.py) | Mở Firefox và terminal trên Ubuntu, ghi các mốc trên hệ thống thật và dọn VM thử. |

**Tài liệu vận hành** · [Chạy lab thật và quay lại demo](docs/setup.md) · [Runbook giữa kỳ](docs/runbook.md) · [Dựng lab](docs/phase-0-setup.md) · [Checklist bàn giao](docs/phase-0-checklist.md)
