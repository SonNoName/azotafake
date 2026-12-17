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

## 2. Cài đặt & Chạy Local

### Yêu cầu
- Node.js 20+
- PostgreSQL 15+ (local hoặc Neon Postgres)

### Các bước thực hiện

```bash
cd azota-app
npm install
cp .env.example .env
```

Chỉnh sửa file `.env`:

```env
# Kết nối PostgreSQL
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/azota"

# Chuỗi bí mật JWT (>= 32 ký tự ngẫu nhiên)
AUTH_SECRET="thay-bang-chuoi-bi-mat-ngau-nhien-32-ky-tu"

# Mã mời để tạo thêm tài khoản giáo viên tại /register
TEACHER_INVITE_CODE="AZOTA-TEACHER-2025"

# Tài khoản giáo viên mặc định (dùng cho prisma db seed)
SEED_TEACHER_EMAIL="teacher@azota.local"
SEED_TEACHER_PASSWORD="MatKhauGiaoVien123!"
SEED_TEACHER_NAME="Cô Giáo"

# Lưu trữ file: "local" khi chạy máy cá nhân, "vercel-blob" khi deploy Vercel
STORAGE_DRIVER="local"
BLOB_READ_WRITE_TOKEN=""
MAX_UPLOAD_MB="25"
```

Đồng bộ schema, tạo tài khoản giáo viên mặc định và chạy dev server:

```bash
npx prisma db push
npm run db:seed
npm run dev
```

Mở `http://localhost:3000`. Bạn có thể gửi trực tiếp `SEED_TEACHER_EMAIL` và `SEED_TEACHER_PASSWORD` cho giáo viên để đăng nhập ngay tại `/login`, hoặc gửi `TEACHER_INVITE_CODE` để giáo viên tự đăng ký tại `/register`.

Chạy kiểm thử unit/integration (Vitest):

```bash
npm test
```

---

## 3. Hướng dẫn Deploy lên GitHub -> Vercel + Neon Postgres + Vercel Blob

1. **Tạo Database trên Neon Postgres**:
   - Đăng nhập [Neon](https://neon.tech) và tạo project mới.
   - Sao chép **Pooled connection string** (`DATABASE_URL`, thường có `?sslmode=require`).

2. **Tạo Storage trên Vercel Blob**:
   - Trong project trên [Vercel](https://vercel.com), vào tab **Storage -> Create Database -> Blob**.
   - Sao chép biến `BLOB_READ_WRITE_TOKEN` (Vercel tự gắn hoặc hiển thị trong Storage settings).

3. **Đẩy mã nguồn lên GitHub & Import vào Vercel**:
   - Push thư mục `azota-app` lên repository GitHub.
   - Trên Vercel, chọn **Add New Project**, chọn repo vừa push, đặt **Root Directory** là `azota-app` (nếu repo chứa cả thư mục cha).

4. **Cấu hình Environment Variables trên Vercel**:
   Vào **Settings -> Environment Variables** và thêm đầy đủ các biến sau (cho Production & Preview):
   - `DATABASE_URL` = Connection string từ Neon Postgres
   - `AUTH_SECRET` = Chuỗi ngẫu nhiên bảo mật (VD: `openssl rand -hex 32`)
   - `TEACHER_INVITE_CODE` = Mã mời giáo viên của trường
   - `STORAGE_DRIVER` = `vercel-blob`
   - `BLOB_READ_WRITE_TOKEN` = Token từ Vercel Blob
   - `MAX_UPLOAD_MB` = `25`
   - `SEED_TEACHER_EMAIL` = Email giáo viên mặc định
   - `SEED_TEACHER_PASSWORD` = Mật khẩu giáo viên mặc định
   - `SEED_TEACHER_NAME` = Tên hiển thị giáo viên

5. **Khởi tạo bảng dữ liệu & Seed giáo viên lên Neon**:
   Chạy từ máy local với `DATABASE_URL` trỏ tới Neon Postgres:

   **Trên Bash / Zsh:**
   ```bash
   cd azota-app
   DATABASE_URL="postgresql://..." npx prisma db push
   DATABASE_URL="postgresql://..." SEED_TEACHER_EMAIL="..." SEED_TEACHER_PASSWORD="..." SEED_TEACHER_NAME="..." npm run db:seed
   ```

   **Trên Fish shell:**
   ```fish
   cd azota-app
   env DATABASE_URL="postgresql://..." npx prisma db push
   env DATABASE_URL="postgresql://..." SEED_TEACHER_EMAIL="..." SEED_TEACHER_PASSWORD="..." SEED_TEACHER_NAME="..." npm run db:seed
   ```

6. **Deploy & Kiểm thử nhanh sau deploy**:
   - Nhấn **Redeploy** trên Vercel (lệnh build mặc định `next build`, `postinstall` tự chạy `prisma generate`).
   - Sau khi deploy xong, mở `/huong-dan` để xem hướng dẫn đầy đủ cho Giáo viên & Học sinh.
   - **Test nhanh bằng 2 trình duyệt**: dùng cửa sổ thường để đăng nhập Giáo viên (`/login`), tạo lớp từ khung Excel chuẩn (`/api/classes/roster-template`), chạy thử nhận dạng đề mẫu (`/teacher/exams/new`); mở cửa sổ Ẩn danh để đăng ký Học sinh, nhập mã lớp xác nhận `"Đây là tôi"`, nộp bài tập và thi thử.
