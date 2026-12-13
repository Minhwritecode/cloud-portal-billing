![StrataCloud Billing — cover art](docs/demo/landing/cover.svg)

# StrataCloud Billing

![Python](https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white) ![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=101828) ![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white) ![Flask](https://img.shields.io/badge/Flask-API-000000?logo=flask&logoColor=white) ![OpenStack](https://img.shields.io/badge/OpenStack-DevStack-ED1944?logo=openstack&logoColor=white)

Cổng VPS tự phục vụ cho doanh nghiệp vừa và nhỏ. Khách hàng chọn cấu hình, tạo máy ảo và theo dõi phí trong project của mình. Nhà vận hành có thể lấy UUID từ một dòng phí để tìm đúng máy trong OpenStack Horizon.**[Landing page](#landing)** · **[Rà soát ổn định](#stability)** · **[Demo DevStack thật](#demo-devstack)** · **[Demo giao diện · mock](docs/demo/workspace/project-tour.mp4)** · **[Ảnh giao diện](#workspace)** · **[Chạy thử](#chay-thu)** · **[Giải pháp thương mại](docs/commercial.md)** · **[Bảng giá demo](docs/commercial.md#gia-demo)**

<a id="demo-devstack"></a>

## Demo thực nghiệm trên DevStack thật · 11/12/2026

Luồng tích hợp mới đã tạo VM qua StrataCloud trên project DevStack `devstack-alt`, ghi phí bằng worker Python, lập hóa đơn từ ledger SQLite, tải CSV, tắt VM để so UUID/trạng thái trên Horizon rồi bật lại. VM được **giữ ở trạng thái `ACTIVE`** sau demo; VM có sẵn trong project khác không bị thay đổi.

| Kết quả | Bằng chứng |
| --- | --- |
| VM `sme-web-0355c2` · `m1.tiny` · UUID `15534bec-5f34-4e56-ad61-ab426591be83` · project `faa8c88b62dd4b9e8051fefd0d0bbc0a` | [Thông tin VM](docs/demo/devstack-real/vm.json) · [Ảnh ACTIVE trên portal](docs/demo/devstack-real/active.png) · [Ảnh cùng UUID trên Horizon khi SHUTOFF](docs/demo/devstack-real/horizon.png) |
| Hai kỳ UTC có phí compute `1.200 đ/kỳ`, tổng trước thuế `2.400 đ` | [Lịch sử phí](docs/demo/devstack-real/billing.png) · [Stdout hai lần chạy worker](docs/demo/devstack-real/ubuntu-terminal.txt) |
| Hóa đơn `SC-DAC0C4E8`: VAT mẫu 8% (`192 đ`), tổng `2.592 đ` | [Chi tiết hóa đơn](docs/demo/devstack-real/invoice-detail.png) · [CSV đã xuất](docs/demo/devstack-real/demo-invoice.csv) |

**Video demo:** [Tham quan giao diện web trên DevStack](docs/demo/devstack-real/portal-devstack.mp4) · [Terminal Ubuntu: `openstack server show` và chạy worker hai lần](docs/demo/devstack-real/ubuntu-terminal.mp4). Video portal được dựng từ ảnh Selenium chụp trực tiếp các màn hình trong lúc chạy; video terminal được dựng từ stdout thực đã ghi bằng `tee`. UTM đang chạy GNOME Wayland và chặn desktop capture trực tiếp, nên các video không giả làm bản quay toàn desktop. Ảnh, CSV và log gốc vẫn được lưu kèm trong repo.

| Portal · VM đang `ACTIVE` | Horizon · cùng UUID khi `SHUTOFF` |
| --- | --- |
| [![VM thật trên portal](docs/demo/devstack-real/active.png)](docs/demo/devstack-real/portal-devstack.mp4) | [![Đối chiếu VM trên Horizon](docs/demo/devstack-real/horizon.png)](docs/demo/devstack-real/horizon.png) |

| Ledger phí theo giờ | Chi tiết hóa đơn đã xuất |
| --- | --- |
| [![Phí compute theo UUID và kỳ UTC](docs/demo/devstack-real/billing.png)](docs/demo/devstack-real/billing.png) | [![Chứng từ demo và tổng thanh toán](docs/demo/devstack-real/invoice-detail.png)](docs/demo/devstack-real/demo-invoice.csv) |

> Hạ tầng VM, trạng thái Nova/Horizon, danh mục OpenStack và các dòng phí của VM là dữ liệu DevStack thật. VAT 8%, nội dung doanh nghiệp, kho/báo cáo/tự động hóa và thanh toán chỉ phục vụ demo; CSV là chứng từ thử nghiệm, không phải hóa đơn thuế hay xác nhận thanh toán.

<a id="workspace"></a>

## Không gian làm việc

![Tổng quan StrataCloud trong project lab](docs/demo/workspace/overview.png)

| Danh mục OpenStack | Đơn giá VPS |
| --- | --- |
| [![Image, flavor và mạng của project](docs/demo/workspace/catalog.png)](docs/demo/workspace/catalog.png) | [![Giá ACTIVE, SHUTOFF, volume và IP](docs/demo/workspace/pricing.png)](docs/demo/workspace/pricing.png) |

Ảnh giao diện mới được chụp ở chế độ **mock**. Màu navy, cyan, thanh điều hướng và bố cục đăng nhập kế thừa thiết kế Cloud Portal của thành viên nhóm. Các luồng VM, mức sử dụng, bảng giá và hóa đơn dùng chung phiên đăng nhập Flask và project.

- **Khách hàng** có thể tự đăng ký một project mock, chọn cấu hình VPS, theo dõi thời gian quan sát và lập hóa đơn từ sổ phí của project. Tài khoản real do nhà vận hành gắn với named cloud của Keystone.
- **Người quản lý bảng giá** đặt đơn giá compute có hiệu lực từ một giờ UTC trong tương lai. Form tạo VM và worker đọc cùng bảng giá. Giá mới áp dụng trong cùng môi trường mock hoặc real.
- **Đối soát** bắt đầu từ tháng UTC. Mỗi khoản phí chỉ xuất hiện trên một hóa đơn mới. Dòng chi tiết chứa UUID, trạng thái và kỳ ghi sổ của VM. Có thể xuất CSV hoặc thử thanh toán bằng ví mô phỏng.

## Một VM đi qua portal như thế nào?

| Ở portal | Trong hạ tầng |
| --- | --- |
| **Chọn và tạo máy.** Người dùng đặt tên, chọn image, flavor và mạng trong project. | Flask tra danh mục qua OpenStack SDK. Nova tạo VM từ image của Glance và kết nối mạng Neutron. |
| **Kiểm tra và vận hành.** Tab **Máy ảo** hiển thị UUID, IP, trạng thái, chi tiết và console log. | Yêu cầu bật, tắt hoặc xóa đi đến Nova. Cùng UUID có thể được tra cứu trên Horizon. |
| **Đối chiếu phí.** Tab **Lịch sử phí** hiển thị từng kỳ UTC cùng tiền compute, storage và network. | Worker lấy mẫu trạng thái và ghi vào SQLite. Khóa duy nhất theo project, UUID và kỳ cho phép chạy lại mà giữ nguyên khoản đã ghi. |

### Video nghiệm thu DevStack trên Ubuntu UTM (giao diện trước khi hợp nhất)

[![Giao diện tổng quan tài chính và các tab dịch vụ trong lần quay DevStack](docs/demo/portal/overview.png)](docs/demo/portal/portal-tour.mp4)

| Xem | Nội dung |
| --- | --- |
| [Tham quan portal · 1 phút 42 giây](docs/demo/portal/portal-tour.mp4) | Tạo VM thật, xem sổ phí từ 0:38, thử các phân hệ thương mại từ 0:43 và đối chiếu Horizon từ 1:26. |
| [GNOME Terminal · 1 phút 15 giây](docs/demo/portal/ubuntu-terminal.mp4) | Dấu nhắc của máy Ubuntu UTM, UUID đọc từ Nova, hai lần chạy worker trong cùng kỳ và kết quả kiểm tra sau khi bật lại VM. |
| [Vòng đời VM đến bước xóa · MP4](docs/demo/lab/stratacloud-demo.mp4) | Lần nghiệm thu trước trên một VM thử riêng, gồm tạo, tắt, đối chiếu, bật và xóa. |

**Theo dấu giao dịch ở lần nghiệm thu trước.** Portal cấp máy `sme-web-1cc032`. Khi worker quan sát máy ở trạng thái `ACTIVE`, flavor `m1.tiny` phát sinh 1.200 đ compute. [Form cấp VPS](docs/demo/portal/create.png) · [Máy đã cấp](docs/demo/portal/active.png) · [Dòng phí](docs/demo/portal/billing.png) · [Horizon](docs/demo/portal/horizon.png) · [Terminal](docs/demo/portal/terminal.png)

### Các màn hình thương mại

Các ảnh dưới đây ghi lại phiên bản trước khi hợp nhất. Chúng cho phép thử quy trình từ chứng từ và kho đến báo cáo và chính sách ngân sách. Các khoản mẫu trong giao diện chưa đi qua ngân hàng hoặc cổng thanh toán.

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
| Web | React 19, TypeScript, Vite, Tailwind CSS | Mười màn hình dùng chung phiên đăng nhập. [Mã giao diện](stratacloud-billing/src/App.tsx) |
| API | Python, Flask, OpenStack SDK | Tra tài khoản và project ở server, kiểm tra yêu cầu, lấy danh mục và gửi lệnh cho hạ tầng. [API](app/portal.py) · [Adapter SDK](openstack_client/portal.py) |
| Hạ tầng lab | OpenStack DevStack trên Ubuntu UTM | Keystone cấp token theo project, Nova quản lý VM, Glance cung cấp image, Neutron quản lý mạng và Cinder cung cấp thông tin volume. Horizon dùng để đối chiếu. |
| Tính cước | Worker Python, SQLite | Lưu sổ giao dịch theo giờ UTC và giữ lịch sử sau khi xóa VM. [Worker](billing/worker.py) · [Schema](database/storage.py) |
| Kiểm chứng | pytest, Node.js Test Runner, Selenium, FFmpeg | Kiểm tra phạm vi project, công thức billing và ghi lại thao tác trên ứng dụng đang chạy. [Kết quả nghiệm thu](docs/test-plan.md) |

**Một giờ được tính như thế nào?** Worker có thể quét mỗi 60 giây. Trạng thái tính được phí mà nó quan sát đầu tiên trong giờ UTC quyết định khoản phí cho giờ đó. Compute của `m1.tiny` là 1.200 đ khi `ACTIVE` hoặc 240 đ khi `SHUTOFF`. Volume gắn vào máy và floating IP được cộng riêng. `BUILD` và `ERROR` được bỏ qua. Màn hình sử dụng hiển thị thời gian ước tính từ các lần lấy mẫu. Hóa đơn tháng đọc số tiền đã chốt trong sổ giờ UTC. Kiểm tra số dư trước cấp phát, thu tiền qua ngân hàng và tự động chốt kỳ là các mốc phát triển tiếp theo. [Quy tắc và ví dụ tính phí](docs/commercial.md#gia-demo)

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


<a id="landing"></a>

## Landing page và đăng nhập

Khi chưa đăng nhập, `/` hiển thị landing page tương tác của StrataCloud: hero, tính năng, quy trình, bảng giá demo, bằng chứng nghiệm thu và CTA vào portal. **Mở Portal** cuộn đến form đăng nhập/đăng ký. Đăng ký lab chỉ mở khi Flask `/api/access` cho phép; tài khoản mock có project mô phỏng riêng. Landing page vẫn hiển thị khi API dừng, còn lỗi đăng nhập được báo qua API client dùng chung.

<a id="stability"></a>

## Rà soát lỗi và giữ ổn định luồng

PR [#5](https://github.com/Minhwritecode/cloud-portal-billing/pull/5) đã được hợp nhất vào `main` sau khi GitHub xác nhận không có conflict. Thay đổi của thành viên nhóm được rà soát theo các lỗi trong ảnh: contract API guardrail không khớp React, validate đầu vào chưa đủ, frontend có thao tác im lặng khi API lỗi, dashboard gọi OpenStack lặp theo từng VM và CSV chưa chặn formula injection.

- **Guardrail:** API trả cả `evaluation` và `event` để màn hình automation đọc kết quả; mục tiêu lịch lấy từ VM trong project hiện tại và đồng bộ sau refresh.
- **Backend:** kiểm tra kiểu/phạm vi số, enum và trường được phép ghi; giới hạn lượt thử xác thực. Các yêu cầu VM và lịch sử phí vẫn theo project.
- **OpenStack và SQLite:** gom tra cứu flavor/volume theo lô; tự nâng schema mock cũ thêm `created_at`, bật WAL và busy timeout.
- **React và CSV:** lỗi HTTP/network được đưa ra giao diện; giữ BOM cho Excel và escape ô CSV có thể bị hiểu là công thức.
- **Demo Ubuntu:** script kiểm tra môi trường đồ họa, CirrOS, trình duyệt, driver và font; video terminal lấy từ log lệnh thực.

| Kiểm tra tại máy trên bản đã rà soát | Kết quả |
| --- | --- |
| Backend pytest | 9/9 passed |
| Billing engine Node tests | 9/9 passed |
| React production build | TypeScript và Vite build thành công |
| Python compile, shell syntax, SVG và `git diff --check` | Thành công |

Trong lần rà soát này, portal chạy ở mock mode; không tạo, xóa hay thay đổi VM DevStack. Cổng thanh toán, ví, VAT, kho, báo cáo và guardrail vẫn là mô phỏng; không thu tiền thật hoặc tự động dừng VM.
