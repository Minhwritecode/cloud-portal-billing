# StrataCloud Billing cho doanh nghiệp

**Tự cấp máy chủ ảo, biết project nào dùng tài nguyên và vì sao phát sinh phí.** StrataCloud Billing đặt một cổng dịch vụ phía trước cụm OpenStack. Khách hàng chọn cấu hình VPS trên web. Đội vận hành đối chiếu từng khoản phí bằng mã máy ảo và kỳ sử dụng.

[Đặt lịch demo](https://github.com/Minhwritecode/cloud-portal-billing/issues/new?title=Yeu+cau+demo+StrataCloud) · [Dùng thử trên máy](setup.md) · [Xem bảng giá demo](#gia-demo) · [Xem video sản phẩm](demo/portal/portal-tour.mp4)

## Từ phiếu yêu cầu đến một VPS

Một nhóm phát triển cần máy thử nghiệm cho bản phát hành mới. Với quy trình thủ công, nhóm phải gửi ticket, chờ người vận hành tạo máy và tra lại nhiều nơi để tìm chi phí cuối tháng. Trên portal, nhóm đăng nhập vào project của mình, chọn image, flavor, mạng và đặt tên máy. Flask gửi yêu cầu qua OpenStack SDK. Khi Nova báo `ACTIVE`, nhóm thấy UUID, địa chỉ IP và có thể mở console log, tắt, bật lại hoặc xóa máy.

Khi cần giải thích một khoản phí, người vận hành tra UUID đó trong sổ phí và trên Horizon. Một dòng giao dịch cho biết kỳ UTC, trạng thái máy và số tiền cho compute, volume, floating IP. Lịch sử vẫn tra cứu được sau khi xóa VM. [Video đối chiếu với Horizon](demo/portal/portal-tour.mp4)

## Ai dùng và nhận được gì?

| Người dùng | Tình huống | Giá trị cần đối chiếu khi thử nghiệm |
| --- | --- | --- |
| SME có đội IT nội bộ | Cấp môi trường thử nghiệm cho mỗi nhóm | Nhóm tự tạo và tắt máy. IT tra được chi phí của từng project. |
| Nhà cung cấp VPS | Mở cổng khách hàng trên cụm OpenStack đang vận hành | Danh mục image, flavor và mạng do hạ tầng cung cấp xuất hiện trên portal. Nhà vận hành quản trị danh mục tại OpenStack. |
| Đội DevOps hoặc FinOps | Giải thích khoản phí cho một ứng dụng | Từ dòng phí truy ngược đến VM, kỳ UTC và trạng thái được tính tiền. |
| Trường học và phòng lab | Giao project cho từng nhóm thực hành | Mỗi nhóm có danh sách máy và lịch sử riêng. Giảng viên có thể trình diễn cùng UUID trên Horizon. |

<a id="gia-demo"></a>

## Bảng giá dùng trong lab

Các mức dưới đây dùng để thử công thức tính cước. Khi báo giá triển khai, nhà cung cấp cần xác định chi phí hạ tầng, hỗ trợ, thuế và điều kiện dịch vụ của mình.

| Flavor | Compute khi ACTIVE | Compute khi SHUTOFF |
| --- | ---: | ---: |
| m1.tiny | 1.200 đ/giờ | 240 đ/giờ |
| m1.small | 2.600 đ/giờ | 520 đ/giờ |
| m1.medium | 5.200 đ/giờ | 1.040 đ/giờ |
| m1.large | 10.400 đ/giờ | 2.080 đ/giờ |
| c2.xlarge | 19.800 đ/giờ | 3.960 đ/giờ |

Worker quét tài nguyên theo project. Trong một giờ UTC, lần quan sát đầu tiên gặp trạng thái tính được phí sẽ tạo một giao dịch. `ACTIVE` tính đủ compute, `SHUTOFF` tính 20%. Hai trạng thái này cộng 25 đ/GB volume gắn với VM và 350 đ/VM có floating IP cho kỳ đó. Worker bỏ qua `BUILD` và `ERROR`. Quét lại cùng kỳ giữ nguyên dòng phí. Ví dụ, một máy `m1.tiny` được ghi nhận lúc `ACTIVE` rồi tắt trong cùng giờ vẫn có một khoản compute 1.200 đ cho giờ đó. [Công thức trong worker](../billing/worker.py)

## Từ bản trình diễn đến dịch vụ thương mại

| Nghiệp vụ | Có thể xem trong bản hiện tại | Mốc để đưa vào vận hành thương mại |
| --- | --- | --- |
| Cấp VPS | Đăng nhập theo project, chọn tài nguyên, thao tác vòng đời VM thật trên DevStack | Chốt quota, quy trình cấp tài khoản, phục hồi dịch vụ và tiêu chí nghiệm thu cho cụm của khách hàng. |
| Ghi nhận sử dụng | Sổ SQLite lưu phí compute, storage và network theo VM và giờ. Worker ghi thêm thời gian ACTIVE/SHUTOFF ước tính giữa hai lần lấy mẫu. Khóa duy nhất chống ghi trùng. | Đo thời lượng ở từng trạng thái, chia kỳ đến phút hoặc giây, xử lý sự kiện đến muộn và đối soát với dữ liệu nguồn. |
| Ví và thanh toán | Form nạp tiền, chọn phương thức và giao dịch mô phỏng để trình diễn trải nghiệm khách hàng. | Lập sổ biến động số dư, xác minh webhook, chống xử lý thanh toán trùng, xử lý hoàn tiền và kiểm tra số dư trước khi tạo VPS. |
| Hóa đơn và báo cáo | Lập hóa đơn theo tháng từ từng dòng sổ phí chưa được lập chứng từ, xuất CSV và xem lại chứng từ cũ. Báo cáo vẫn chạy theo yêu cầu. | Khóa kỳ tự động, đối soát tiền thu, chạy lịch nền và gửi báo cáo. |
| Kho và ngân sách | Thử xuất kho, xem nhật ký và lưu ngưỡng cảnh báo bằng dữ liệu mô phỏng trong project. | Kết nối quota, tồn khả dụng và lịch hạ tầng thật. Thêm phê duyệt, nhật ký và khôi phục khi thao tác tự động thất bại. |

Một đợt thử nghiệm có thể bắt đầu với một project, một flavor và một kỳ đối soát. Hai bên đối chiếu ba con số trước khi mở rộng: số VPS cấp thành công, số kỳ cước duy nhất trong sổ và tổng phí giải thích được theo UUID. Khi bổ sung cổng thanh toán, bước nghiệm thu tiếp theo là lần theo một giao dịch từ webhook đến số dư và hóa đơn.

## Phạm vi truy cập và bằng chứng vận hành

Flask ánh xạ tài khoản portal vào project phía máy chủ. Ở chế độ thật, SDK dùng named cloud của project và đối chiếu project ID qua Keystone. Nova xử lý máy ảo, Glance cung cấp image, Neutron cung cấp mạng và Cinder cung cấp thông tin volume. Horizon là giao diện đối chiếu cho nhà vận hành.

Bài lab đã kiểm tra bằng hai project, kiểm tra truy cập VM qua UUID, chạy lại worker cùng kỳ và đọc lại sổ phí. Đây là môi trường DevStack trên Ubuntu trong UTM. SLA, audit log doanh nghiệp, bảo mật production và chứng nhận tuân thủ là những điều kiện phải được đánh giá riêng trước một hợp đồng dịch vụ. [Checklist và kết quả kiểm thử](test-plan.md) · [Screencast terminal Ubuntu](demo/portal/ubuntu-terminal.mp4)

## Tài liệu kỹ thuật

- **Hạ tầng và phân quyền.** [OpenStack](https://docs.openstack.org/) · [Nova](https://docs.openstack.org/nova/latest/) · [Neutron](https://docs.openstack.org/neutron/latest/) · [Glance](https://docs.openstack.org/glance/latest/) · [Keystone](https://docs.openstack.org/keystone/latest/) · [Horizon](https://docs.openstack.org/horizon/latest/) · [Security Guide](https://docs.openstack.org/security-guide/)
- **Đo usage và đối soát để nghiên cứu tiếp.** [Ceilometer](https://docs.openstack.org/ceilometer/latest/) · [CloudKitty](https://docs.openstack.org/cloudkitty/) · [FinOps Foundation](https://www.finops.org/) · [Invoicing & Chargeback](https://www.finops.org/framework/capabilities/invoicing-chargeback/) · [ISO 8601](https://www.iso.org/iso-8601-date-and-time-format.html)
- **Công nghệ của portal.** [React](https://react.dev/) · [Vite](https://vite.dev/) · [Flask](https://flask.palletsprojects.com/) · [OpenStack SDK](https://docs.openstack.org/openstacksdk/latest/) · [SQLite](https://www.sqlite.org/docs.html)
- **Tham khảo cho lộ trình thanh toán và bảo mật ứng dụng.** [Stripe Docs](https://docs.stripe.com/) · [Stripe API](https://docs.stripe.com/api) · [OWASP Top 10](https://owasp.org/www-project-top-ten/)

Bạn có thể dùng repo để chạy lab hoặc mở một yêu cầu trao đổi về triển khai. Kênh liên hệ bên dưới là issue công khai của dự án. [Dùng thử](setup.md) · [Liên hệ triển khai](https://github.com/Minhwritecode/cloud-portal-billing/issues/new?title=Trao+doi+trien+khai+StrataCloud)
