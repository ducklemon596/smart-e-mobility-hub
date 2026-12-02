# Demo Smart E-Mobility Hub

V07 · CR-2056 · CH-C-08 · 08:16–11:16 · INC-305

Kịch bản đã chạy thử từ fixture demo-v3, sau đó reset qua giao diện trước khi ghi hình. Playwright dùng cùng một context và tab từ Student sang Operator.

| Tiêu chí | Kết quả |
|---|---|
| Xe và lượt trả | V07 được đặt, kiểm tra, lấy và trả tại Campus A. Receipt hiện 24% và Needs charging. |
| Lịch sạc tự động | Dòng CR-2056 hiện Accepted sau khi trả xe. Script đọc trụ CH-C-08 và giờ 08:16 từ dòng này. |
| Đồng hồ và kết nối | Demo clock hiện phút 08:16 sau Advance. Sự kiện Presence của V07 được chấp nhận, lịch đổi sang Charging. |
| Ghi nhận sự cố và ngắt sạc | Cable fault được ghi trên CH-C-08. Sau khi lưu, đúng dòng V07 đổi sang Interrupted. |
| Dashboard | Cảnh báo INC-305 mang trạng thái Pending. Danh sách Vehicles vẫn hiển thị V07 ở Campus A với 24% pin. |
| Video (FFprobe) | 210.00 giây, 1920 × 1080 (16:9), 30 FPS, H.264/MP4, 6300 khung hình, một luồng video và không có audio. |
| Hình ảnh | Chỉ viewport của sản phẩm, con trỏ và vòng click được thêm lúc chạy. Không có phụ đề, tiêu đề chèn thêm hoặc thao tác reset trong video. |

Ứng dụng dùng đồng hồ chạy theo thời gian thực. Video giãn đều thời gian quan sát của bản ghi, để vẫn có thể dùng Demo clock tới đúng giờ đã đọc trên lịch trước khi đồng hồ đi qua mốc đó.

Đã xem các khung hình tại 00:00, 00:15, 00:49, 01:20, 02:10, 02:25, 02:56 và 03:24. Receipt, lịch V07, sự kiện kết nối và cảnh báo cuối đều nằm trong khung hình.

Để quay lại, cần Node.js, Playwright, Google Chrome, FFmpeg có bộ mã hóa libx264 và FFprobe. Nếu các công cụ đã nằm trong PATH và Playwright đã được cài cho dự án, chạy `node demo-output/demo.mjs`. Có thể dùng `--rehearse` để chạy thử mà không ghi video. Các biến `DEMO_TOOLS`, `CHROME_PATH`, `FFMPEG_PATH` và `FFPROBE_PATH` hỗ trợ môi trường cài riêng.
