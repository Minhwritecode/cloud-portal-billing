# StrataCloud Billing

Giao diện React có bảy mục sau đăng nhập. Tổng quan, Máy ảo và Lịch sử phí hiển thị dữ liệu theo project. Hóa đơn, Kho tài nguyên, Báo cáo và Tự động hóa trình diễn quy trình thương mại với Flask và dữ liệu mô phỏng. Dùng npm với Node 22.12 trở lên.

```bash
npm ci
npm test
npm run build
```

Chạy Flask từ thư mục gốc. Khi phát triển giao diện, chạy thêm `npm run dev` ở thư mục này. Vite chuyển tiếp API đến Flask. Entry point là `src/main.tsx`. Mã NestJS trong `src/server/` là bản tham khảo của prototype.

Xem [hướng dẫn chạy mock, DevStack và billing](../docs/setup.md).
