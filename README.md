# Minto — Quản lý công việc cá nhân

Ứng dụng HTML, CSS và JavaScript dạng module; Firebase Authentication dùng email/mật khẩu, Firestore lưu hồ sơ, công việc và thói quen riêng theo từng tài khoản. Khi chưa cấu hình Firebase, ứng dụng chạy chế độ demo, hiển thị một số công việc mẫu ban đầu và lưu dữ liệu bằng localStorage trên thiết bị.

## Chạy thử

Mở thư mục bằng một máy chủ tĩnh hỗ trợ ES modules (ví dụ Live Server trong VS Code), sau đó truy cập `index.html`. Không mở trực tiếp bằng `file://`.

## Kết nối Firebase

1. Tạo project trên Firebase Console, thêm ứng dụng Web và bật **Authentication → Email/Password**.
2. Tạo cơ sở dữ liệu **Cloud Firestore**.
3. Điền thông tin ứng dụng vào `firebase-config.js`.
4. Sao chép nội dung `firestore.rules` vào mục **Firestore Database → Rules** rồi publish.
5. Triển khai thư mục này lên Firebase Hosting hoặc một máy chủ tĩnh hỗ trợ HTTPS.

Hồ sơ và điểm được lưu tại `users/{uid}`; công việc tại `users/{uid}/tasks/{taskId}`; thói quen tại `users/{uid}/habits/{habitId}`; phần quà cá nhân tại `users/{uid}/rewards/{rewardId}`; lịch sử đổi quà tại `users/{uid}/redemptions/{redemptionId}`. Quy tắc Firestore giới hạn việc truy cập vào dữ liệu thuộc UID đã đăng nhập.

## Chức năng

- Tạo tài khoản, đăng nhập và đăng xuất bằng email/mật khẩu.
- Tổng quan với thống kê công việc, bộ lọc nhanh và nhịp điệu tuần.
- Tạo, đọc, chỉnh sửa, hoàn thành, tìm kiếm, lọc và xóa công việc.
- Theo dõi phần trăm tiến độ trong ngày cho từng công việc.
- Tạo thói quen một lần, theo dõi chung trong danh sách “Việc của bạn” và check-in hằng ngày; trạng thái tự làm mới theo ngày, mỗi thói quen nhận điểm tối đa một lần mỗi ngày.
- Công việc dễ/vừa/khó nhận lần lượt 1/2/3 điểm khi hoàn thành lần đầu; có thể tự tạo, sửa, xóa phần quà và đổi lặp lại khi đủ điểm.
- Điểm được cập nhật nguyên tử trên Firestore; lịch sử đổi quà được lưu riêng và không bị mất khi xóa phần quà.
- Cập nhật tên hiển thị; giao diện tương thích điện thoại và máy tính.
