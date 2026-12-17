import Link from "next/link";
import { getSessionUser } from "@/lib/auth";
import { QuickAccessBox } from "@/components/ui/QuickAccessBox";
import { ThemeToggle } from "@/components/ui/ThemeToggle";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const user = await getSessionUser();

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5">
          <Link href="/" className="text-xl font-bold tracking-tight text-blue-600">
            Azota School
          </Link>
          <div className="flex items-center gap-3 text-sm font-medium">
            <ThemeToggle />
            <Link
              href="/huong-dan"
              className="rounded-lg px-3 py-2 text-slate-600 hover:bg-slate-100 hover:text-blue-600"
            >
              Hướng dẫn
            </Link>
            {user ? (
              <Link
                href={user.role === "TEACHER" ? "/teacher" : "/student"}
                className="rounded-lg bg-blue-600 px-4 py-2 text-white hover:bg-blue-700"
              >
                {user.role === "TEACHER" ? "Vào trang Giáo viên" : "Vào trang Học sinh"}
              </Link>
            ) : (
              <>
                <Link
                  href="/login"
                  className="rounded-lg border border-slate-300 px-4 py-2 text-slate-700 hover:bg-slate-50"
                >
                  Đăng nhập
                </Link>
                <Link
                  href="/register"
                  className="rounded-lg bg-blue-600 px-4 py-2 text-white hover:bg-blue-700"
                >
                  Đăng ký
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-10">
        {user && (
          <div className="mb-8 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-blue-200 bg-blue-50 px-5 py-4">
            <div>
              <p className="text-sm font-semibold text-blue-900">
                Xin chào, {user.fullName || (user.role === "TEACHER" ? "Giáo viên" : "Học sinh")}!
              </p>
              <p className="text-xs text-blue-700">
                Bạn đang đăng nhập với vai trò{" "}
                {user.role === "TEACHER" ? "Giáo viên" : "Học sinh"}.
              </p>
            </div>
            <Link
              href={user.role === "TEACHER" ? "/teacher" : "/student"}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
            >
              {user.role === "TEACHER" ? "Vào trang Giáo viên" : "Vào trang Học sinh"}
            </Link>
          </div>
        )}

        <section className="grid items-center gap-8 lg:grid-cols-2">
          <div className="space-y-5">
            <span className="inline-block rounded-full bg-blue-100 px-3 py-1 text-xs font-semibold text-blue-700">
              Nền tảng học tập sạch · Không quảng cáo
            </span>
            <h1 className="text-3xl font-bold leading-tight text-slate-900 sm:text-4xl">
              Giao bài tập, chấm bài trực tiếp &amp; tổ chức thi trực tuyến cho trường học
            </h1>
            <p className="text-base leading-relaxed text-slate-600">
              Tạo lớp từ file Excel trong 30 giây, học sinh xác nhận{" "}
              <strong className="font-semibold text-slate-800">&ldquo;Đây là tôi&rdquo;</strong>,
              giáo viên chấm bài tập trực tiếp trên ảnh/PDF với kho nhận xét nhanh, và tạo đề thi
              từ Word/PDF chỉ trong vài cú nhấp chuột.
            </p>
            <div className="flex flex-wrap gap-3 pt-1">
              {user ? (
                <Link
                  href={user.role === "TEACHER" ? "/teacher" : "/student"}
                  className="rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white shadow-xs hover:bg-blue-700"
                >
                  {user.role === "TEACHER" ? "Mở bảng điều khiển Giáo viên" : "Mở góc Học sinh"}
                </Link>
              ) : (
                <>
                  <Link
                    href="/register"
                    className="rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white shadow-xs hover:bg-blue-700"
                  >
                    Bắt đầu miễn phí
                  </Link>
                  <Link
                    href="/login"
                    className="rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Đã có tài khoản? Đăng nhập
                  </Link>
                </>
              )}
            </div>
          </div>

          <QuickAccessBox />
        </section>

        <section className="mt-14 grid gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="text-sm font-semibold text-slate-900">Quản lý lớp &amp; Cấp mật khẩu Excel</h3>
            <p className="mt-1.5 text-sm text-slate-600">
              Nhập danh sách lớp từ file .xlsx khung chuẩn, tự động cấp mật khẩu 5 ký tự duy nhất ra
              file Excel hoặc cho học sinh đối chiếu tên &ldquo;Đây là tôi&rdquo;.
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="text-sm font-semibold text-slate-900">Chấm bài tập trực tiếp</h3>
            <p className="mt-1.5 text-sm text-slate-600">
              Xem ảnh, PDF, Word, Excel ngay trên trình duyệt. Chấm đúng/sai, xoay ảnh, vẽ nhận xét,
              dùng Kho nhận xét và yêu cầu nộp lại bài.
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="text-sm font-semibold text-slate-900">Thi trực tuyến 3 dạng &amp; Phổ điểm</h3>
            <p className="mt-1.5 text-sm text-slate-600">
              Hỗ trợ đúng 3 dạng chấm tự động (Trắc nghiệm, Đúng/Sai, Trả lời ngắn — không có Tự luận),
              bắt buộc toàn màn hình, trộn đề theo nhóm và xuất báo cáo Excel 3 sheet.
            </p>
          </div>
        </section>
      </main>
    </div>
  );
}
