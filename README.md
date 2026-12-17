# Azota School — Nền tảng Giao bài tập & Thi trực tuyến (Không quảng cáo)

Ứng dụng web cho trường học thay thế Azota với trải nghiệm sạch, **0 quảng cáo**, xây dựng bằng **Next.js App Router**, **Prisma + PostgreSQL**, **Tailwind CSS** và **Vercel Blob / Local Storage**.

## 1. Tính năng chính

- **Tài khoản & Phân quyền Giáo viên / Học sinh**:
  - Đăng ký giáo viên yêu cầu `TEACHER_INVITE_CODE` (so sánh an toàn bằng `crypto.timingSafeEqual`).
  - Hỗ trợ tạo sẵn tài khoản giáo viên mặc định qua `prisma/seed.ts` để trao trực tiếp cho giáo viên sử dụng.
  - Học sinh có thể làm bài tập/thi dưới dạng khách (khi giáo viên cho phép không cần đăng nhập) bằng cookie `azota_guest`.
- **Quản lý lớp & Điểm danh Excel (`"Đây là tôi"`)**:
  - Tạo lớp với mã lớp 6 ký tự duy nhất, tải file Excel mẫu (`.xlsx`) và nhập hàng loạt danh sách học sinh.
  - Học sinh nhập mã lớp, tìm đúng tên mình và xác nhận `"Đây là tôi"` (cập nhật nguyên tử `studentId: null` chống trùng lặp `409 Conflict`).
  - Giáo viên có nút `"Yêu cầu xác thực lại"` để gỡ liên kết khi học sinh chọn nhầm tên.
- **Bài tập (`Bài tập`) & Chấm bài trực tiếp trên trình duyệt**:
  - Xem trực tiếp ảnh, PDF, `.docx` (mammoth), `.xlsx`, audio/video ngay trên trình duyệt.
  - Học sinh có thể tải file, chụp ảnh từ camera hoặc vẽ trực tiếp trên canvas.
  - Giáo viên chấm bài bằng **GradingCanvas**: 1 chạm tích xanh `✓`, 2 chạm gạch đỏ `✗`, vẽ tự do, chèn chữ + **Kho nhận xét**, xoay ảnh 90°, tự gợi ý điểm, gửi lời phê và `"Yêu cầu nộp lại bài"`.
- **Đề thi (`Đề thi`) đa chế độ & Giám sát thi**:
  - 3 cách tạo đề: tách câu thông minh từ `.docx`/`.pdf` (nhận diện đáp án tô đậm/gạch chân/chữ đỏ/`*`/bảng `HẾT`, khóa đáp án `#`, giữ nhóm câu `keepTogether`, công thức KaTeX), **Phiếu trả lời PDF chia đôi**, hoặc tạo thủ công với số câu tùy ý (`1..500+`).
  - Tùy biến thang điểm theo từng dạng câu (`Trắc nghiệm`, `Đúng/Sai` theo Bộ GD&ĐT / chia đều / tự nhập điểm từng mức đúng, `Trả lời ngắn` chuẩn hóa `-1,25` = `-1.25`, `Tự luận`).
  - Giám sát thi với **5 giây gia hạn** khi thoát toàn màn hình/chuyển cửa sổ trên máy tính, tạm dừng khi mở hộp thoại tải file tự luận, không tự nộp bài, tùy chọn chụp webcam định kỳ.
  - Thống kê **Phổ điểm** và xuất báo cáo **Excel 3 sheet** (`Bảng điểm`, `Chi tiết câu hỏi`, `Lịch sử giám sát`).

---

