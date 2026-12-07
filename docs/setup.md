# Hướng dẫn cài đặt

## Chạy Flask và test local

Từ thư mục gốc của repo:

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python -m pytest -q
python run.py
```

Giữ Flask chạy và mở terminal thứ hai để kiểm tra:

```bash
curl http://127.0.0.1:8000/health
```

## Kiểm tra OpenStack thật

Tạo cloud `portal` theo [hướng dẫn kết nối của nhóm](../README.md#máy-của-thành-viên-nhóm). Chạy từ thư mục gốc trong terminal đã kích hoạt `.venv`:

```bash
export OS_CLIENT_CONFIG_FILE="$HOME/.config/openstack/clouds.yaml"
openstack --os-cloud portal token issue -f value -c expires
python scripts/phase1_demo.py --cloud portal
```

Flask hiện phục vụ `/health`. Demo OpenStack chạy bằng script riêng. [Mẫu cấu hình ứng dụng](../.env.example) dành cho bước nối Flask với SDK và billing trong các phase tiếp theo.
