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

## Quay lại demo trên màn hình Ubuntu

Chạy từ một phiên desktop Ubuntu đang mở. Cần Firefox, geckodriver, `xwininfo`, GNOME Terminal, `gdbus` và một phiên X11 hoặc XWayland. Script mở một profile Firefox mới và một cửa sổ GNOME Terminal dưới tài khoản Ubuntu hiện tại. Mật khẩu portal được sinh tạm cho lần chạy. Thông tin đăng nhập Horizon được lấy từ named cloud và nhập giữa hai đoạn ghi hình.

Chọn một project demo trống có image CirrOS, flavor `m1.tiny` và mạng `private`, cùng một named cloud thuộc project thứ hai. Build React trước. Thay địa chỉ Horizon bên dưới bằng dashboard cùng host với Keystone của lab. Dùng thư mục đầu ra trống.

```bash
source .venv/bin/activate
python -m pip install selenium imageio-ffmpeg pillow
python scripts/record_lab.py --cloud devstack --other-cloud devstack-alt \
  --horizon http://DEVSTACK_VM_IP/dashboard --output /tmp/stratacloud-demo
```

Các cảnh quay gồm bảy màn hình portal, hai lần chạy worker, đối chiếu UUID trên Horizon và vòng đời VM. Trong phần thương mại, script lập hóa đơn mẫu, xuất hai đơn vị trong kho, chạy báo cáo và lưu ngưỡng cảnh báo ngân sách. Video MP4 có chú thích tiếng Việt. Script kiểm tra hai project và dùng SQLite tạm riêng cho lần quay.

Thêm `--keep-vm` vào lệnh trên nếu muốn mở lại máy sau buổi demo. Tùy chọn này giữ VM cả khi phiên ghi hình bị ngắt. Khi kết thúc thành công, VM ở `ACTIVE`. Theo mặc định script xóa máy thử. Một VM giữ lại tiếp tục dùng quota của project. Chạy tiếp phần CLI bên dưới trên **project demo trống khác** nếu bạn đã giữ VM và vẫn muốn quay bài xóa máy.

Để quay riêng phần thực hành CLI trong GNOME Terminal thật trên Ubuntu, dùng cùng môi trường Python và một project demo trống. Script mở một cửa sổ X11 riêng, xác thực bằng named cloud, tạo một VM CirrOS riêng cho clip, kiểm tra phí và xóa VM. Lệnh dưới đây tạo một tệp MP4 mới.

```bash
python scripts/record_terminal.py --cloud devstack --output /tmp/ubuntu-terminal.mp4
```
