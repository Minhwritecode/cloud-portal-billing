# Chạy StrataCloud Billing

## 1. Cài Flask và build React

Từ thư mục gốc, dùng Python 3.12 và Node 22.12 trở lên. Repo dùng npm và khóa phiên bản bằng `stratacloud-billing/package-lock.json`.

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
cd stratacloud-billing
npm ci
npm test
npm run build
cd ..
python -m pytest -q
```

Trên máy lab này, nếu terminal chưa nhận lệnh `npm`, thêm thư mục shim Corepack vào PATH trước khi chạy các lệnh npm.

```bash
export PATH="/usr/lib/chatgpt/resources/cua_node/lib/node_modules/corepack/shims:$PATH"
```

## Sử dụng portal hợp nhất

Ở chế độ mock, chọn **Tạo tài khoản dùng thử** trên trang đăng nhập để tạo project riêng. Ở chế độ real, tạo tài khoản qua lệnh `add-user --cloud` với named cloud của đúng project.

Để quản lý giá, chạy `flask --app run grant-pricing-admin alice` sau khi đã tạo tài khoản Alice với username `alice`. Trong **Bảng giá**, tài khoản này có thể đặt giá compute theo flavor từ một đầu giờ UTC trong tương lai. Giá có hiệu lực cho các project thuộc cùng chế độ. Phí đã ghi giữ nguyên.

Chạy `python -m billing.worker --loop` để thu thập mức sử dụng. Mẫu đầu tiên thiết lập mốc thời gian. Hai mẫu liên tiếp cùng trạng thái ACTIVE hoặc SHUTOFF, cách nhau tối đa hai chu kỳ quét, được cộng vào thời gian ước tính của VM. Các VM biến mất khỏi lần quét vẫn có lịch sử. Worker tiếp tục ghi phí theo giờ UTC với khóa project, UUID, kỳ. Bảng thời gian quan sát không tạo thêm khoản phí.

Trong **Hóa đơn & thanh toán**, chọn tháng UTC và nhập thông tin khách hàng. Chứng từ lấy các khoản chưa được lập hóa đơn trong tháng. Nếu lập thêm sau đó, chứng từ mới chỉ chứa các khoản phát sinh thêm. Hóa đơn mô phỏng từ phiên bản cũ vẫn hiển thị với nhãn riêng. Việc nâng cấp không suy đoán các dòng ledger cho những chứng từ cũ vốn không có chi tiết. Thanh toán và nạp ví là nghiệp vụ mô phỏng.

## 2. Chạy mock với hai tài khoản

Mỗi lệnh tạo tài khoản sẽ hỏi mật khẩu. Dùng tên riêng cho từng tài khoản, chạy các lệnh từ thư mục gốc. Flask lưu hash mật khẩu, project, VM mock và sổ phí trong SQLite. Hai tài khoản cùng project có cùng phạm vi tài nguyên.

```bash
export OPENSTACK_MODE=mock
flask --app run add-user alice --project team-a
flask --app run add-user bob --project team-b
python run.py
```

Mở [portal local](http://127.0.0.1:8000), đăng nhập bằng `alice`, chọn **Máy ảo → Tạo VM**, nhập tên và chọn image, flavor, network. Bấm tên VM để xem UUID và chi tiết. Danh sách tự cập nhật sau mỗi 5 giây. Mở cửa sổ riêng tư và đăng nhập bằng `bob` để kiểm tra project thứ hai.

Khi sửa React, giữ Flask chạy và chạy `npm run dev` từ `stratacloud-billing/`. Vite chuyển tiếp các yêu cầu `/api` sang Flask trên port 8000. Sau khi build, Flask phục vụ trực tiếp giao diện tại port 8000.

## 3. Chạy trên DevStack

Trên máy lab hiện tại, hai named cloud theo project là `devstack` và `devstack-alt`. Với máy khác, dùng tên cloud trong `clouds.yaml` của nhóm. Đặt `OS_CLIENT_CONFIG_FILE` nếu file ở vị trí riêng. Dừng Flask mock, nhập các lệnh sau trong môi trường Python của dự án.

```bash
export OPENSTACK_MODE=real
openstack --os-cloud devstack token issue -f value -c project_id
openstack --os-cloud devstack-alt token issue -f value -c project_id
flask --app run add-user alice-lab --cloud devstack
flask --app run add-user bob-lab --cloud devstack-alt
python run.py
```

1. Đăng nhập bằng `alice-lab`. Kiểm tra nhãn **REAL** và project ID trên portal.
2. Chọn image CirrOS, flavor `m1.tiny`, network `private`. Tạo một VM có tên riêng cho lần nghiệm thu.
3. Chờ danh sách hiện `ACTIVE`. Đối chiếu UUID ở **Horizon → Project → Compute → Instances**. Mở console log và tìm dấu hiệu guest đã boot.
4. Đăng nhập bằng `bob-lab` ở cửa sổ riêng và xác minh cả danh sách lẫn URL trực tiếp đều giới hạn theo project.
5. Chạy worker trong lúc VM còn `ACTIVE`. Kiểm tra lịch sử phí rồi tắt, chờ `SHUTOFF`, bật, chờ `ACTIVE` và xóa VM thử.

## 4. Tính phí và đọc sổ giao dịch

Mở terminal khác ở thư mục gốc, kích hoạt `.venv`, chọn cùng `OPENSTACK_MODE` và `DATABASE_URL` như Flask. Hai lệnh dưới đây chạy một lần hoặc chạy liên tục.

```bash
python -m billing.worker
python -m billing.worker --loop
```

Worker lấy mẫu trạng thái VM và ghi một kỳ tròn theo giờ UTC. Lần quan sát đầu tiên có trạng thái tính phí trong giờ quyết định số tiền của kỳ đó. `BILLING_INTERVAL_SECONDS` (mặc định 60) là khoảng nghỉ giữa hai lần quét. Chạy lại cùng giờ giữ nguyên giao dịch cũ. Demo dùng giờ tròn, không chia theo số phút VM thực sự hoạt động.

| Flavor | Compute ACTIVE (đồng/giờ) |
| --- | ---: |
| m1.tiny | 1.200 |
| m1.small | 2.600 |
| m1.medium | 5.200 |
| m1.large | 10.400 |
| c2.xlarge | 19.800 |

`SHUTOFF` tính 20% compute. Cả hai trạng thái cộng 25 đồng/GB volume Cinder gắn vào VM và 350 đồng nếu VM có floating IP, mỗi giờ. VM ở `BUILD`, `ERROR` và các trạng thái khác được bỏ qua. Form tạo VM chỉ hiển thị flavor đã có giá. Số tiền là VND, làm tròn compute đến đồng. Ví dụ `m1.tiny` không có volume và floating IP ghi 1.200 đồng khi ACTIVE hoặc 240 đồng khi SHUTOFF.

Chọn **Lịch sử phí → Làm mới**. SQLite giữ lịch sử cả khi xóa VM hoặc khởi động lại Flask. `DATABASE_URL=sqlite:///cloudportal.db` lưu ở thư mục làm việc. Có thể dùng đường dẫn tuyệt đối, ví dụ `sqlite:////tmp/portal-demo.db`, cho một lần chạy độc lập.

## Hợp đồng API

Session cookie xác định tài khoản. Flask tra project và cloud ở phía server cho mỗi request. Các POST từ React gửi JSON và header `X-Portal-Request: 1`. Lỗi API trả JSON có trường `message`.

| Endpoint | Dữ liệu |
| --- | --- |
| POST /api/login | Nhận username, password. Trả username, project, mode. |
| GET /api/session · POST /api/logout | Đọc hoặc kết thúc phiên. |
| GET /api/catalog | images, flavors, networks có id và name. Flavor có thêm hourlyRateVnd. |
| GET /api/vms · GET /api/vms/{id} | VM có id, name, status, flavor, image, addresses, attachedVolumeGb, floatingIp. |
| POST /api/vms | Nhận name, imageId, flavorId, networkId. HTTP 201 trả id, name, status. |
| POST /api/vms/{id}/actions | Nhận action là start, stop hoặc delete. HTTP 202 khi lệnh được tiếp nhận. Đọc lại trạng thái qua GET. |
| GET /api/vms/{id}/console | Trả output dạng văn bản. |
| GET /api/billing | Trả entries và totalVnd của project. Mỗi dòng có kỳ UTC, UUID VM, trạng thái và các thành phần phí. |

<a id="demo-devstack-ubuntu"></a>

## Chạy lại demo DevStack trên Ubuntu

Chạy trong phiên desktop Ubuntu đang đăng nhập. Cần Firefox, geckodriver, GNOME Terminal, `xwininfo`, gdbus, Python SDK và một React build đã tạo. Chọn named cloud trỏ tới project trống có image CirrOS, flavor `m1.tiny` và mạng `private`; chọn một project thứ hai để kiểm tra cô lập. Horizon phải cùng host Keystone.

```bash
source .venv/bin/activate
python -m pip install selenium imageio-ffmpeg pillow
npm --prefix stratacloud-billing run build
python scripts/record_lab.py \
  --cloud devstack-alt --other-cloud devstack \
  --horizon http://DEVSTACK_IP/dashboard \
  --output /tmp/stratacloud-demo \
  --database cloudportal.db --keep-vm
```

Script đăng ký hai tài khoản portal, sinh mật khẩu ngẫu nhiên và chỉ in mật khẩu đó vào terminal. Database mặc định được giữ ở `cloudportal.db`; đừng đưa mật khẩu vào README hoặc commit. Thay tên cloud, host Horizon và thư mục đầu ra theo lab của bạn. `--keep-vm` giữ VM cả khi demo dừng sớm; khi thành công, script xác minh lại trạng thái `ACTIVE`.

Bản demo lưu ảnh từ trình duyệt, CSV hóa đơn, metadata VM, stdout lệnh và hai video walkthrough. Video portal ghép các ảnh browser chụp khi thao tác; video terminal trình bày stdout thực đã thu bằng `tee`. GNOME Wayland trong UTM không cấp quyền desktop capture trực tiếp cho script. Những phần thương mại như kho, báo cáo, chính sách ngân sách, VAT 8% và thanh toán được mô phỏng; VM, Nova/Horizon và ledger của project chọn chạy là thật.

Để tiếp tục một phiên đã tạo VM nhưng bị ngắt giữa chừng, dùng cùng database, username và thư mục đầu ra, đồng thời truyền mật khẩu qua biến môi trường. Cờ `--resume-vm` không tạo VM mới:

```bash
export STRATACLOUD_DEMO_PASSWORD='mật-khẩu-đã-in-khi-tạo-tài-khoản'
python scripts/record_lab.py \
  --cloud devstack-alt --other-cloud devstack \
  --horizon http://DEVSTACK_IP/dashboard \
  --output /tmp/stratacloud-demo --database cloudportal.db \
  --keep-vm --resume-vm VM_UUID
unset STRATACLOUD_DEMO_PASSWORD
```

`scripts/record_terminal.py` là kịch bản CLI cũ có thể tạo rồi xóa VM thử; chạy riêng chỉ trên project thử nghiệm nếu cần minh họa vòng đời xóa máy.
