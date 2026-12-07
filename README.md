# Cloud Portal

Đồ án xây dựng cổng tự phục vụ để người dùng quản lý máy ảo OpenStack và theo dõi phí sử dụng.

## Trạng thái hiện tại

**Phase 1 đã hoàn thành theo mốc demo giữa kỳ.** Kết quả đã ghi nhận trên Ubuntu VM chạy DevStack:

- `phase1_demo.sh`: `PHASE 1 RESULT: PASS`.
- Python `openstacksdk` xác thực thành công với OpenStack API.
- Có image CirrOS ở trạng thái `ACTIVE`.
- Có các flavor và network `shared`, `public`, `private`.
- `nova-compute`, Neutron OVN agents đang `UP`.
- Lần demo ghi nhận `SERVERS (0)`. Mốc giữa kỳ nghiệm thu kết nối và đọc tài nguyên qua SDK.

Trạng thái chạy trong VM, password, database, image, network và token không được lưu trong Git.

| Phần | Trạng thái hiện tại | Mốc tiếp theo |
| --- | --- | --- |
| Phase 0 — Hạ tầng | Có Ubuntu VM và DevStack phục vụ demo. Các mục bàn giao cần xác nhận theo môi trường thực tế. | Kiểm tra kết nối từ máy thành viên và ghi lại cấu hình lab. |
| Phase 1 — Demo giữa kỳ | Hoàn thành. `PHASE 1 RESULT: PASS` đã được ghi nhận. | Dùng lại runbook khi cần trình diễn kết nối. |
| Phase 2 — SDK | Có script demo đọc tài nguyên và hàm mở kết nối. Chế độ `mock` hiện trả về `None`. | Xây SDK quản lý VM và chạy vòng đời VM trên DevStack. |
| Phase 3 — Web | Flask có `GET /health` và một bài test. | Làm đăng nhập, phân quyền và giao diện quản lý VM. |
| Phase 4 — Billing | Worker mới in thông báo mẫu. | Chốt công thức, lưu giao dịch và kiểm thử chống ghi trùng. |

## Việc tiếp theo và phân công

Bắt đầu Phase 2 ngay. Chốt dữ liệu đầu vào, đầu ra, trạng thái và lỗi giữa SDK, web và billing. Web và billing có thể làm song song bằng dữ liệu giả lập trong lúc kiểm tra kết nối thật. Mốc tích hợp đầu tiên là **tạo VM từ web và thấy VM chuyển sang `ACTIVE` trên DevStack**.

| Người | Phần việc | Bàn giao |
| --- | --- | --- |
| 1 | DevStack và tích hợp | Môi trường dùng chung, tài khoản theo project, kiểm tra kết nối và kịch bản nghiệm thu |
| 2 | SDK OpenStack | Chế độ `mock`/`real`, danh mục tài nguyên và thao tác quản lý VM |
| 3 | Web Flask | Đăng nhập, phân quyền ở backend, màn hình VM và lịch sử phí |
| 4 | Billing | Công thức tính phí, DB, worker và kiểm thử giao dịch |

**Nhóm 3 người** gộp DevStack với SDK, giữ web và billing là hai phần riêng.

**Nhóm 4 người muốn chia web thành hai phần** có thể gộp DevStack với SDK, rồi chia ba phần còn lại thành backend Flask, giao diện và billing. Backend và giao diện chốt trước endpoint, dữ liệu trả về và cách hiển thị lỗi.

Theo dõi từng đầu việc trong [checklist hoàn thành dự án](docs/test-plan.md) và các mục vận hành trong [checklist hạ tầng](docs/phase-0-checklist.md).

## Cấu trúc setup

```text
cloud-portal/
├── docs/
│   ├── phase-0-setup.md          # VMware, Ubuntu, DevStack, networking
│   └── phase-0-checklist.md      # tiêu chí nghiệm thu hạ tầng
├── infra/
│   ├── devstack/local.conf.example
│   └── openstack/clouds.yaml.example
├── scripts/
│   ├── verify-devstack.sh
│   └── verify-host.sh
├── openstack_client/             # SDK wrapper, sẽ phát triển ở phase sau
├── billing/                      # billing, sẽ phát triển ở phase sau
└── tests/
```

## Bắt đầu từ đâu

- Chạy Flask và test từ thư mục gốc theo [hướng dẫn cài đặt](docs/setup.md).
- Dùng OpenStack VM của nhóm theo [hướng dẫn kết nối](#làm-việc-nhóm-với-một-openstack-vm-dùng-chung).
- Khi cần dựng lại lab, dùng [hướng dẫn Phase 0](docs/phase-0-setup.md), [mẫu DevStack](infra/devstack/local.conf.example) và [mẫu clouds.yaml](infra/openstack/clouds.yaml.example).

## Demo Phase 1

Sau khi DevStack chạy và đã xác thực bằng `openrc`, nhóm có thể chạy bộ demo read-only:

```bash
cd ~/cloud-portal-billing
chmod +x scripts/phase1_demo.sh
./scripts/phase1_demo.sh
```

Script này kiểm tra token, service, compute, network, image, flavor, server và kết nối Python SDK. Nó không tạo hoặc xóa tài nguyên.

## Kịch bản demo giữa kỳ bằng Mac và UTM Ubuntu

Mục tiêu demo:

```text
MacBook
└── UTM Ubuntu VM
    └── DevStack/OpenStack
        └── Python openstacksdk gọi trực tiếp OpenStack API
```

Tất cả lệnh bên dưới chạy **trong Terminal của Ubuntu VM**, không chạy trong Terminal macOS. MacBook chỉ dùng để mở UTM và hiển thị màn hình demo.

### Chuẩn bị trước giờ demo

Chỉ cần làm một lần trước buổi bảo vệ:

```bash
cd ~/cloud-portal-billing
git pull origin main

python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt

cd /opt/stack/devstack
source openrc admin admin
```

Kiểm tra nhanh trước buổi demo:

```bash
openstack token issue
openstack compute service list
openstack network agent list
openstack image list
openstack flavor list
openstack network list
```

Các tài nguyên đang có trong môi trường demo hiện tại:

```text
Image: cirros-0.6.3-x86_64-disk
Flavor: m1.tiny, m1.small, m1.medium, ...
Network: private, public, shared
```

### Kịch bản trình diễn chính

#### 1. Mở môi trường cloud

```bash
hostname -I
cd /opt/stack/devstack
source openrc admin admin
```

#### 2. Chứng minh xác thực với Keystone

```bash
openstack token issue
```

Nói với hội đồng: “Portal/SDK có thể xác thực trực tiếp với Keystone của OpenStack.”

#### 3. Chứng minh các service đang hoạt động

```bash
openstack service list
openstack compute service list
openstack network agent list
```

Kết quả cần thấy các service/agent ở trạng thái `enabled`, `up` hoặc `UP`.

#### 4. Chứng minh OpenStack có tài nguyên để cấp VM

```bash
openstack image list
openstack flavor list
openstack network list
```

#### 5. Chạy demo Python SDK read-only

```bash
cd ~/cloud-portal-billing
source .venv/bin/activate
source /opt/stack/devstack/openrc admin admin

./scripts/phase1_demo.sh
```

Kết quả cần có:

```text
AUTHENTICATION: OK
CONNECTION: Python openstacksdk -> OpenStack API
PHASE 1 RESULT: PASS
```

Đây là phần chứng minh trực tiếp bằng Python, không chỉ dùng Horizon hay thao tác thủ công.

#### 6. Tùy chọn tạo VM để demo end-to-end

Nếu muốn cho hội đồng thấy OpenStack thực sự tạo VM:

```bash
cd /opt/stack/devstack
source openrc admin admin

openstack server create demo-vm \
  --image cirros-0.6.3-x86_64-disk \
  --flavor m1.tiny \
  --network private
```

Theo dõi trạng thái:

```bash
watch -n 3 'openstack server show demo-vm -f value -c status'
```

Kết quả cần chuyển từ:

```text
BUILD
ACTIVE
```

Khi đã `ACTIVE`, hiển thị chi tiết:

```bash
openstack server show demo-vm
openstack server list
```

Nếu cần xem log khởi động:

```bash
openstack console log show demo-vm | tail -n 50
```

#### 7. Đối chiếu trên Horizon

Lấy IP Ubuntu VM:

```bash
hostname -I
```

Mở trình duyệt trong Ubuntu hoặc trên Mac nếu mạng cho phép:

```text
http://IP_UBUNTU_VM/dashboard
```

Đăng nhập bằng tài khoản `admin` và mở `Compute → Instances`. VM `demo-vm` phải xuất hiện ở trạng thái `Active`.

#### 8. Dọn VM sau demo

Nếu không cần giữ VM:

```bash
openstack server delete demo-vm
```

### Chuỗi lệnh ngắn nhất để demo

Nếu đã chuẩn bị sẵn mọi thứ, chỉ cần chạy:

```bash
cd ~/cloud-portal-billing
source .venv/bin/activate
source /opt/stack/devstack/openrc admin admin
./scripts/phase1_demo.sh

openstack server create demo-vm \
  --image cirros-0.6.3-x86_64-disk \
  --flavor m1.tiny \
  --network private

watch -n 3 'openstack server show demo-vm -f value -c status'
```

Kịch bản này chứng minh đầy đủ:

```text
Keystone authentication
→ OpenStack service health
→ Python SDK direct connection
→ Image/flavor/network discovery
→ Nova creates a real VM
→ VM becomes ACTIVE
```

Nếu chỉ cần chứng minh kết nối direct theo yêu cầu giữa kỳ, dừng sau `PHASE 1 RESULT: PASS`. Bước tạo `demo-vm` là phần bổ sung để demo thuyết phục hơn.

## Làm việc nhóm với một OpenStack VM dùng chung

Git chỉ đồng bộ source code và script. `git clone` **không** sao chép trạng thái Ubuntu VM, DevStack, database OpenStack, image, network, server, password hay token. Vì vậy, clone repository trên máy thành viên không tự làm máy đó có OpenStack.

Với nhóm 4 người, cách đơn giản nhất là dùng một VM DevStack làm máy chủ tích hợp:

```text
Máy của thành viên A        Máy của bạn
Project + openstacksdk ───► Ubuntu VM + DevStack/OpenStack
                              └── Keystone/Nova/Neutron/Glance
```

### Máy chủ DevStack của bạn

Giữ UTM/Ubuntu VM đang chạy và lấy IP của VM:

```bash
hostname -I
```

Ví dụ:

```text
192.168.1.120
```

Máy thành viên phải truy cập được OpenStack API:

```bash
curl -i http://192.168.1.120/identity/v3
```

Nếu không truy cập được, kiểm tra UTM network mode. Bridged networking thường thuận tiện hơn cho các máy cùng LAN. Nếu nhóm làm từ các mạng khác nhau, cần VPN như Tailscale/ZeroTier hoặc port forwarding an toàn; không mở OpenStack trực tiếp ra Internet.

### Máy của thành viên nhóm

Thành viên clone repository một lần:

```bash
git clone https://github.com/Minhwritecode/cloud-portal-billing.git
cd cloud-portal-billing
```

Cài môi trường Python:

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
```

Tạo credential file riêng ngoài repository:

```bash
mkdir -p ~/.config/openstack
cp infra/openstack/clouds.yaml.example ~/.config/openstack/clouds.yaml
chmod 600 ~/.config/openstack/clouds.yaml
```

Trong `~/.config/openstack/clouds.yaml`, thay `CHANGE_ME_VM_IP` bằng IP Ubuntu VM của bạn và điền credential lab được nhóm thống nhất. Không gửi password qua Git hoặc commit file này.

Kiểm tra kết nối từ máy thành viên bằng tài khoản của project:

```bash
export OS_CLIENT_CONFIG_FILE="$HOME/.config/openstack/clouds.yaml"
openstack --os-cloud portal token issue -f value -c expires
python scripts/phase1_demo.py --cloud portal
```

Nếu thành công, thành viên đang gọi trực tiếp OpenStack VM của bạn qua API; họ không cần cài DevStack riêng. Trong môi trường production không dùng chung tài khoản `admin`; hãy cấp credential/project riêng cho từng người. Tài khoản `admin` chỉ dùng để setup và kiểm tra hạ tầng.

### Khi nào thành viên cần VM riêng?

Nếu muốn mỗi người tự chạy OpenStack độc lập khi máy chủ của bạn tắt, mỗi người phải tự có:

1. VMware/UTM.
2. Ubuntu VM riêng.
3. DevStack riêng.
4. `local.conf` riêng với `HOST_IP` và password riêng.
5. Image, flavor, network và credential riêng.

Khi đó thành viên làm theo [`docs/phase-0-setup.md`](docs/phase-0-setup.md). Repository chỉ cung cấp template và script; nó không thể tái tạo toàn bộ trạng thái OpenStack hiện tại bằng `git clone`.

### Quy trình cập nhật code của nhóm

```bash
cd ~/cloud-portal-billing
git pull origin main
```

Sau mỗi lần cập nhật, chạy test local:

```bash
source .venv/bin/activate
python -m pytest -q
```

## Chạy ứng dụng local

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
python -m pytest -q
```

Chạy `python run.py`. Từ terminal thứ hai, kiểm tra:

```bash
curl http://127.0.0.1:8000/health
```

## Hai chế độ kết nối

- `OPENSTACK_MODE=mock` là mặc định của hàm kết nối. Hiện hàm trả về `None`. Phase 2 bổ sung dữ liệu và thao tác VM giả lập.
- `OPENSTACK_MODE=real` mở kết nối bằng `openstacksdk` với named cloud trong `clouds.yaml`. Phase 2 sẽ nối hàm này với Flask và nạp cấu hình từ `.env`.

Không commit `.env`, `clouds.yaml`, password, token, private key, file image hoặc file máy ảo lên Git.

## Ghi chú quan trọng

DevStack là môi trường development/test, không phải production. DevStack phải chạy trên Ubuntu VM riêng vì quá trình cài đặt thay đổi đáng kể hệ thống. Cấu hình VMware và DevStack trong repository là template; các giá trị như IP, interface và password phải được điền theo mạng thực tế của nhóm.

## Quy trình Git

```bash
git checkout -b feature/ten-tinh-nang
git add .
git commit -m "feat: mo ta thay doi"
git push -u origin feature/ten-tinh-nang
```

Mọi thay đổi nên đi qua Pull Request trước khi merge vào `main`.
