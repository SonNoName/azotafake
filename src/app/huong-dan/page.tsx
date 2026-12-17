import Link from "next/link";
import { ThemeToggle } from "@/components/ui/ThemeToggle";

export default function GuidePage() {
  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3.5">
          <Link href="/" className="text-lg font-bold text-blue-600">
            Azota School
          </Link>
          <div className="flex items-center gap-3 text-sm font-medium">
            <ThemeToggle />
            <Link href="/" className="text-slate-600 hover:text-blue-600">
              Trang chủ
            </Link>
            <Link href="/login" className="rounded-lg border border-slate-300 px-3 py-1.5 text-slate-700 hover:bg-slate-50">
              Đăng nhập
            </Link>
            <Link href="/register" className="rounded-lg bg-blue-600 px-3 py-1.5 text-white hover:bg-blue-700">
              Đăng ký
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-8 px-4 py-8">
        <div className="space-y-2">
          <span className="inline-block rounded-full bg-blue-100 px-3 py-1 text-xs font-semibold text-blue-700">
            Tài liệu sử dụng nhanh
          </span>
          <h1 className="text-3xl font-bold text-slate-900">
            Hướng dẫn sử dụng Azota School
          </h1>
          <p className="text-sm text-slate-600">
            Quy trình gọn nhẹ, không quảng cáo dành cho Giáo viên, Học sinh và cách kiểm thử nhanh bằng 2 trình duyệt.
          </p>
        </div>

        <section className="grid gap-6 lg:grid-cols-2">
          <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-bold text-slate-900">1. Dành cho Giáo viên</h2>
              <Link href="/teacher" className="text-xs font-semibold text-blue-600 hover:underline">
                Mở trang Giáo viên &rarr;
              </Link>
            </div>

            <div className="space-y-3 text-sm text-slate-700">
              <div className="rounded-xl bg-slate-50 p-4">
                <h3 className="font-semibold text-slate-900">A. Tạo lớp bằng khung Excel chuẩn (.xlsx)</h3>
                <ol className="mt-1.5 list-decimal space-y-1 pl-4 text-xs leading-relaxed text-slate-600">
                  <li>Vào <strong>Quản lý lớp</strong> &rarr; bấm <strong>Tải file Excel khung chuẩn (.xlsx)</strong> (có sẵn 50 dòng đóng khung, định dạng văn bản giữ số 0 đầu SĐT và sheet Hướng dẫn).</li>
                  <li>Điền <strong>Tên lớp</strong> vào ô màu vàng <code>B2</code> và danh sách học sinh từ dòng 6.</li>
                  <li>Quay lại trang Quản lý lớp, chọn file ở mục <strong>Tạo lớp nhanh từ file .xlsx</strong> để tạo lớp + nhập toàn bộ danh sách chỉ trong 1 bước.</li>
                  <li>Trong chi tiết lớp, dùng <strong>Cấp mật khẩu 5 ký tự (.xlsx)</strong> để tạo nhanh tài khoản + mật khẩu 5 ký tự duy nhất cho học sinh, hoặc gửi <strong>Mã lớp 6 ký tự</strong> để học sinh tự đăng ký.</li>
                </ol>
              </div>

              <div className="rounded-xl bg-slate-50 p-4">
                <h3 className="font-semibold text-slate-900">B. Giao &amp; Chấm bài tập trực tiếp</h3>
                <ol className="mt-1.5 list-decimal space-y-1 pl-4 text-xs leading-relaxed text-slate-600">
                  <li>Vào <strong>Bài tập &rarr; + Tạo bài tập</strong>, chọn lớp, đính kèm đề (ảnh/PDF/Word/Excel), đặt hạn nộp và bật/tắt yêu cầu đăng nhập.</li>
                  <li>Gửi link <code>/bt/[mã]</code> cho học sinh.</li>
                  <li>Mở <strong>DS nộp bài &amp; Chấm bài</strong>: 1 chạm = tích xanh <code>✓</code>, 2 chạm = gạch đỏ <code>✗</code>, vẽ tự do, xoay ảnh 90°, chèn nhanh từ <strong>Kho nhận xét</strong>, lưu điểm hoặc bấm <strong>Yêu cầu nộp lại bài</strong>.</li>
                </ol>
              </div>

              <div className="rounded-xl bg-slate-50 p-4">
                <h3 className="font-semibold text-slate-900">C. Tạo đề thi &amp; Xem Phổ điểm</h3>
                <ol className="mt-1.5 list-decimal space-y-1 pl-4 text-xs leading-relaxed text-slate-600">
                  <li>Chọn 1 trong 3 chế độ: <strong>Tách câu từ Word/PDF</strong> (hỗ trợ nút <em>Chạy thử nhận dạng đề mẫu 3 dạng</em>), <strong>Phiếu PDF chia đôi</strong>, hoặc <strong>Tạo thủ công</strong> với số câu tùy ý (1–500+ câu).</li>
                  <li>Đề thi chỉ gồm <strong>3 dạng chấm điểm tự động</strong>: Trắc nghiệm, Đúng/Sai (3 chế độ điểm) và Trả lời ngắn — <strong>không có Tự luận</strong>.</li>
                  <li>Bật giám sát thi (<strong>bắt buộc toàn màn hình, nhắc nhở khi chuyển tab/cửa sổ hoặc chụp màn hình và ghi nhận số lần vi phạm cho giáo viên — không đuổi khỏi bài thi</strong>, không cần bật webcam) và tải báo cáo <strong>Xuất Excel (3 sheet)</strong> tại mục <strong>Kết quả</strong>.</li>
                </ol>
              </div>
            </div>
          </div>

          <div className="space-y-4">
            <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6">
              <div className="flex items-center justify-between">
                <h2 className="text-xl font-bold text-slate-900">2. Dành cho Học sinh</h2>
                <Link href="/student" className="text-xs font-semibold text-blue-600 hover:underline">
                  Mở trang Học sinh &rarr;
                </Link>
              </div>

              <div className="space-y-3 text-sm text-slate-700">
                <div className="rounded-xl bg-slate-50 p-4">
                  <h3 className="font-semibold text-slate-900">A. Đăng nhập hoặc Tham gia lớp (&ldquo;Đây là tôi&rdquo;)</h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">
                    Nếu giáo viên đã <strong>cấp mật khẩu 5 ký tự bằng Excel</strong>, bạn đăng nhập trực tiếp tại <code>/login</code> bằng <strong>Tên đăng nhập</strong> và <strong>Mật khẩu 5 ký tự</strong>. Hoặc mở link mời / vào <strong>Tham gia lớp</strong>, nhập Mã lớp 6 ký tự và bấm <strong>&ldquo;Đây là tôi&rdquo;</strong>.
                  </p>
                </div>

                <div className="rounded-xl bg-slate-50 p-4">
                  <h3 className="font-semibold text-slate-900">B. Nộp bài tập (/bt/[mã])</h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">
                    Tải file ảnh/PDF/Word, chụp ảnh trực tiếp bằng camera hoặc vẽ/viết lời giải trên bảng vẽ rồi bấm <strong>Nộp bài</strong>. Sau khi giáo viên chấm, xem điểm, lời phê và các dấu tích trực tiếp trên bài làm.
                  </p>
                </div>

                <div className="rounded-xl bg-slate-50 p-4">
                  <h3 className="font-semibold text-slate-900">C. Làm bài thi trực tuyến (/thi/[mã])</h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">
                    Khi bắt đầu thi, hệ thống <strong>bắt buộc toàn màn hình</strong> (không cần bật webcam). Nếu rời toàn màn hình, chuyển tab/cửa sổ hoặc chụp màn hình, hệ thống sẽ <strong>nhắc nhở, yêu cầu quay lại toàn màn hình và ghi nhận số lần vi phạm cho giáo viên (không đuổi khỏi bài thi)</strong>. Đề thi chỉ gồm <strong>3 dạng</strong>: bấm chọn Trắc nghiệm, Đúng/Sai và nhập Trả lời ngắn (không có Tự luận, không cần tải file). Đáp án tự động lưu liên tục (có thể bấm <strong>F5</strong> làm tiếp) và có nút <strong>Đặt cờ</strong> trước khi bấm <strong>Nộp bài</strong>.
                  </p>
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6">
              <h2 className="text-lg font-bold text-amber-950">
                3. Mẹo kiểm thử nhanh với 2 trình duyệt
              </h2>
              <ul className="mt-2 list-disc space-y-1.5 pl-4 text-xs leading-relaxed text-amber-900">
                <li>
                  <strong>Cửa sổ 1 (Trình duyệt thường):</strong> Đăng nhập tài khoản Giáo viên (từ biến <code>SEED_TEACHER_EMAIL</code> / <code>SEED_TEACHER_PASSWORD</code> hoặc đăng ký bằng <code>TEACHER_INVITE_CODE</code>).
                </li>
                <li>
                  <strong>Cửa sổ 2 (Cửa sổ Ẩn danh / Private):</strong> Đăng ký hoặc đăng nhập tài khoản Học sinh để không bị ghi đè cookie phiên làm việc của Giáo viên.
                </li>
                <li>
                  Tạo lớp từ file Excel khung chuẩn ở Cửa sổ 1 &rarr; lấy Mã lớp nhập ở Cửa sổ 2 &rarr; thử giao bài tập, nộp bài, chấm bài, tạo đề thi mẫu và xuất báo cáo Excel 3 sheet.
                </li>
              </ul>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
