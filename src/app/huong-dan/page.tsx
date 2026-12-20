import Link from "next/link";
import { ArrowLeft, ArrowRight, GraduationCap } from "lucide-react";
import { getSessionUser } from "@/lib/auth";
import { ThemeToggle } from "@/components/ui/ThemeToggle";

export const dynamic = "force-dynamic";

export default async function GuidePage() {
  const user = await getSessionUser();
  const dashboardHref = user?.role === "TEACHER" ? "/teacher" : "/student";
  const dashboardLabel =
    user?.role === "TEACHER" ? "Vào trang Giáo viên" : "Vào trang Học sinh";

  return (
    <div className="bg-azota-ambient min-h-screen text-slate-900 dark:text-slate-100">
      <header className="glass-header sticky top-0 z-30 border-b">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3">
          <Link href="/" className="group flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white shadow-sm shadow-blue-600/30 transition group-hover:scale-[1.04]">
              <GraduationCap className="h-5 w-5" />
            </span>
            <span className="text-lg font-extrabold tracking-tight text-slate-900 dark:text-white">
              Azuta
            </span>
          </Link>

          <nav className="flex items-center gap-2 text-sm font-medium sm:gap-2.5">
            <ThemeToggle />
            <Link
              href="/"
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl px-3.5 py-2 text-slate-600 transition hover:bg-white/70 hover:text-blue-600 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-blue-400"
            >
              <ArrowLeft className="h-4 w-4" />
              <span className="hidden sm:inline">Trang chủ</span>
            </Link>

            {user ? (
              <Link
                href={dashboardHref}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-4 py-2 text-white shadow-sm shadow-blue-600/25 transition hover:brightness-110"
              >
                <span>{dashboardLabel}</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            ) : (
              <>
                <Link
                  href="/login"
                  className="inline-flex min-h-[42px] items-center rounded-xl border border-slate-200/90 bg-white/75 px-4 py-2 text-slate-700 transition hover:bg-white dark:border-white/15 dark:bg-white/8 dark:text-slate-200 dark:hover:bg-white/15"
                >
                  Đăng nhập
                </Link>
                <Link
                  href="/register"
                  className="inline-flex min-h-[42px] items-center rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-4 py-2 text-white shadow-sm shadow-blue-600/25 transition hover:brightness-110"
                >
                  Đăng ký
                </Link>
              </>
            )}
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-7 px-4 py-8">
        <div className="space-y-2">
          <span className="glass-card inline-block rounded-full border px-3 py-1 text-xs font-semibold text-blue-700 dark:text-blue-300">
            Tài liệu sử dụng nhanh
          </span>
          <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            Hướng dẫn sử dụng Azuta
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Quy trình gọn nhẹ, không quảng cáo dành cho Giáo viên, Học sinh và cách kiểm thử nhanh bằng 2 trình duyệt.
          </p>
        </div>

        <section className="grid gap-6 lg:grid-cols-2">
          <div className="glass-card space-y-4 rounded-3xl border p-6">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                1. Dành cho Giáo viên
              </h2>
              <Link
                href="/teacher"
                className="inline-flex min-h-[40px] items-center rounded-xl px-3 py-1.5 text-sm font-semibold text-blue-600 hover:bg-blue-50/70 hover:underline dark:text-blue-400 dark:hover:bg-white/10"
              >
                Mở trang Giáo viên &rarr;
              </Link>
            </div>

            <div className="space-y-3 text-sm text-slate-700 dark:text-slate-200">
              <div className="rounded-2xl border border-white/70 bg-white/55 p-4 dark:border-white/8 dark:bg-white/5">
                <h3 className="font-semibold text-slate-900 dark:text-white">
                  A. Tạo lớp bằng khung Excel chuẩn (.xlsx)
                </h3>
                <ol className="mt-1.5 list-decimal space-y-1 pl-4 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  <li>Vào <strong>Quản lý lớp</strong> &rarr; bấm <strong>Tải file Excel khung chuẩn (.xlsx)</strong> (có sẵn 50 dòng đóng khung, định dạng văn bản giữ số 0 đầu SĐT và sheet Hướng dẫn).</li>
                  <li>Điền <strong>Tên lớp</strong> vào ô màu vàng <code>B2</code> và danh sách học sinh từ dòng 6.</li>
                  <li>Quay lại trang Quản lý lớp, chọn file ở mục <strong>Tạo lớp nhanh từ file .xlsx</strong> để tạo lớp + nhập toàn bộ danh sách chỉ trong 1 bước.</li>
                  <li>Trong chi tiết lớp, dùng <strong>Cấp mật khẩu 5 ký tự (.xlsx)</strong> để tạo nhanh tài khoản + mật khẩu 5 ký tự duy nhất cho học sinh, hoặc gửi <strong>Mã lớp 6 ký tự</strong> để học sinh tự đăng ký.</li>
                </ol>
              </div>

              <div className="rounded-2xl border border-white/70 bg-white/55 p-4 dark:border-white/8 dark:bg-white/5">
                <h3 className="font-semibold text-slate-900 dark:text-white">
                  B. Giao &amp; Chấm bài tập trực tiếp
                </h3>
                <ol className="mt-1.5 list-decimal space-y-1 pl-4 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  <li>Vào <strong>Bài tập &rarr; + Tạo bài tập</strong>, chọn lớp, đính kèm đề (ảnh/PDF/Word/Excel), đặt hạn nộp và bật/tắt yêu cầu đăng nhập.</li>
                  <li>Gửi link <code>/bt/[mã]</code> cho học sinh.</li>
                  <li>Mở <strong>DS nộp bài &amp; Chấm bài</strong>: 1 chạm = tích xanh <code>✓</code>, 2 chạm = gạch đỏ <code>✗</code>, vẽ tự do, xoay ảnh 90°, chèn nhanh từ <strong>Kho nhận xét</strong>, lưu điểm hoặc bấm <strong>Yêu cầu nộp lại bài</strong>.</li>
                </ol>
              </div>

              <div className="rounded-2xl border border-white/70 bg-white/55 p-4 dark:border-white/8 dark:bg-white/5">
                <h3 className="font-semibold text-slate-900 dark:text-white">
                  C. Tạo đề thi &amp; Xem Phổ điểm
                </h3>
                <ol className="mt-1.5 list-decimal space-y-1 pl-4 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  <li>Chọn 1 trong 3 chế độ: <strong>Tách câu từ Word/PDF</strong> (hỗ trợ nút <em>Chạy thử nhận dạng đề mẫu 3 dạng</em>), <strong>Phiếu PDF chia đôi</strong>, hoặc <strong>Tạo thủ công</strong> với số câu tùy ý (1–500+ câu).</li>
                  <li>Đề thi chỉ gồm <strong>3 dạng chấm điểm tự động</strong>: Trắc nghiệm, Đúng/Sai (3 chế độ điểm) và Trả lời ngắn — <strong>không có Tự luận</strong>.</li>
                  <li>Bật giám sát thi (<strong>bắt buộc toàn màn hình, nhắc nhở khi chuyển tab/cửa sổ hoặc chụp màn hình và ghi nhận số lần vi phạm cho giáo viên — không đuổi khỏi bài thi</strong>, không cần bật webcam) và tải báo cáo <strong>Xuất Excel (3 sheet)</strong> tại mục <strong>Kết quả</strong>.</li>
                </ol>
              </div>
            </div>
          </div>

          <div className="space-y-4">
            <div className="glass-card space-y-4 rounded-3xl border p-6">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                  2. Dành cho Học sinh
                </h2>
                <Link
                  href="/student"
                  className="inline-flex min-h-[40px] items-center rounded-xl px-3 py-1.5 text-sm font-semibold text-blue-600 hover:bg-blue-50/70 hover:underline dark:text-blue-400 dark:hover:bg-white/10"
                >
                  Mở trang Học sinh &rarr;
                </Link>
              </div>

              <div className="space-y-3 text-sm text-slate-700 dark:text-slate-200">
                <div className="rounded-2xl border border-white/70 bg-white/55 p-4 dark:border-white/8 dark:bg-white/5">
                  <h3 className="font-semibold text-slate-900 dark:text-white">
                    A. Đăng nhập hoặc Tham gia lớp (&ldquo;Đây là tôi&rdquo;)
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    Nếu giáo viên đã <strong>cấp mật khẩu 5 ký tự bằng Excel</strong>, bạn đăng nhập trực tiếp tại <code>/login</code> bằng <strong>Tên đăng nhập</strong> và <strong>Mật khẩu 5 ký tự</strong>. Hoặc mở link mời / vào <strong>Tham gia lớp</strong>, nhập Mã lớp 6 ký tự và bấm <strong>&ldquo;Đây là tôi&rdquo;</strong>.
                  </p>
                </div>

                <div className="rounded-2xl border border-white/70 bg-white/55 p-4 dark:border-white/8 dark:bg-white/5">
                  <h3 className="font-semibold text-slate-900 dark:text-white">
                    B. Nộp bài tập (/bt/[mã])
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    Tải file ảnh/PDF/Word, chụp ảnh trực tiếp bằng camera hoặc vẽ/viết lời giải trên bảng vẽ rồi bấm <strong>Nộp bài</strong>. Sau khi giáo viên chấm, xem điểm, lời phê và các dấu tích trực tiếp trên bài làm.
                  </p>
                </div>

                <div className="rounded-2xl border border-white/70 bg-white/55 p-4 dark:border-white/8 dark:bg-white/5">
                  <h3 className="font-semibold text-slate-900 dark:text-white">
                    C. Làm bài thi trực tuyến (/thi/[mã])
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    Khi bắt đầu thi, hệ thống <strong>bắt buộc toàn màn hình</strong> (không cần bật webcam). Nếu rời toàn màn hình, chuyển tab/cửa sổ hoặc chụp màn hình, hệ thống sẽ <strong>nhắc nhở, yêu cầu quay lại toàn màn hình và ghi nhận số lần vi phạm cho giáo viên (không đuổi khỏi bài thi)</strong>. Đề thi chỉ gồm <strong>3 dạng</strong>: bấm chọn Trắc nghiệm, Đúng/Sai và nhập Trả lời ngắn (không có Tự luận, không cần tải file). Đáp án tự động lưu liên tục (có thể bấm <strong>F5</strong> làm tiếp) và có nút <strong>Đặt cờ</strong> trước khi bấm <strong>Nộp bài</strong>.
                  </p>
                </div>
              </div>
            </div>

            <div className="rounded-3xl border border-amber-300/60 bg-amber-50/85 p-6 shadow-sm dark:border-amber-400/25 dark:bg-amber-950/35">
              <h2 className="text-lg font-bold text-amber-950 dark:text-amber-200">
                3. Mẹo kiểm thử nhanh với 2 trình duyệt
              </h2>
              <ul className="mt-2 list-disc space-y-1.5 pl-4 text-xs leading-relaxed text-amber-900 dark:text-amber-100/90">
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
