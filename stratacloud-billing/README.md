# StrataCloud Billing

Giao diện React của Cloud Portal có hai màn hình nghiệm thu là máy ảo OpenStack và lịch sử phí theo project. Dùng npm với Node 22.12 trở lên.

```bash
npm ci
npm test
npm run build
```

Chạy Flask từ thư mục gốc. Khi phát triển giao diện, chạy thêm `npm run dev` ở thư mục này. Mã NestJS trong `src/server/` và các màn hình mở rộng của prototype được lưu để tham khảo. Entry point hiện tại là `src/main.tsx`.

Xem [hướng dẫn chạy mock, DevStack và billing](../docs/setup.md).
