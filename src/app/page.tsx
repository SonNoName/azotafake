import Link from "next/link";
import {
  ArrowRight,
  BookOpenCheck,
  CheckCircle2,
  ClipboardCheck,
  FileSpreadsheet,
  GraduationCap,
  ShieldCheck,
  Sparkles,
  Trophy,
} from "lucide-react";
import { getSessionUser } from "@/lib/auth";
import { QuickAccessBox } from "@/components/ui/QuickAccessBox";
import { ThemeToggle } from "@/components/ui/ThemeToggle";

export const dynamic = "force-dynamic";

const HIGHLIGHTS = [
  { label: "Dạng câu tự chấm", value: "3 dạng", note: "TN · Đ/S · TLN" },
  { label: "Quảng cáo", value: "0%", note: "Tập trung hoàn toàn" },
  { label: "Cấp tài khoản lớp", value: "Excel", note: "Mật khẩu 5 ký tự" },
  { label: "Bảng xếp hạng", value: "Điểm + Giờ", note: "Tối ưu miễn phí" },
];

const STEPS = [
  {
    step: "01",
    title: "Tạo lớp từ Excel",
    desc: "Tải khung .xlsx chuẩn, điền tên lớp và danh sách học sinh. Hệ thống tự tạo mã lớp và mật khẩu 5 ký tự riêng cho từng em.",
  },
  {
    step: "02",
    title: "Đăng đề Word / PDF",
    desc: "Hỗ trợ tải đề .docx / .pdf có công thức Toán, tự tách câu Trắc nghiệm, Đúng/Sai, Trả lời ngắn và cài hạn giờ làm bài.",
  },
  {
    step: "03",
    title: "Thi, BXH & Xuất báo cáo",
    desc: "Học sinh làm bài toàn màn hình với bàn phím Toán học, xem Bảng xếp hạng điểm & thời gian; giáo viên in danh sách hoặc xuất Excel.",
  },
];

const FEATURES = [
  {
    title: "Quản lý lớp & Cấp mật khẩu Excel",
    desc: "Nhập danh sách lớp từ file .xlsx khung chuẩn (hỗ trợ cả tách Họ đệm + Tên), xuất mật khẩu 5 ký tự không trùng hoặc cho học sinh tự xác nhận “Đây là tôi”.",
    Icon: FileSpreadsheet,
    tone: "bg-blue-50 text-blue-600 dark:bg-blue-950/70 dark:text-blue-400",
  },
  {
    title: "Giao & Chấm bài tập trực tiếp",
    desc: "Xem ảnh, PDF, Word, Excel ngay trên trình duyệt. Chấm đúng/sai, xoay ảnh, vẽ nhận xét, dùng Kho nhận xét nhanh và yêu cầu nộp lại bài.",
    Icon: BookOpenCheck,
    tone: "bg-emerald-50 text-emerald-600 dark:bg-emerald-950/70 dark:text-emerald-400",
  },
  {
    title: "Thi trực tuyến 3 dạng & Bàn phím Toán",
    desc: "Tự động chấm Trắc nghiệm, Đúng/Sai và Trả lời ngắn (không có Tự luận), tích hợp bàn phím ký hiệu Toán học + numpad gọn nhẹ và phổ điểm chi tiết.",
    Icon: ClipboardCheck,
    tone: "bg-indigo-50 text-indigo-600 dark:bg-indigo-950/70 dark:text-indigo-400",
  },
  {
    title: "Giám sát nhắc nhở & BXH điểm + thời gian",
    desc: "Bắt buộc toàn màn hình, chống copy/in ấn; nếu vi phạm sẽ nhắc nhở quay lại và ghi nhận cho giáo viên (không đuổi khỏi bài). BXH xếp theo điểm cao & thời gian nhanh.",
    Icon: Trophy,
    tone: "bg-amber-50 text-amber-600 dark:bg-amber-950/70 dark:text-amber-400",
  },
];

export default async function HomePage() {
  const user = await getSessionUser();
  const dashboardHref = user?.role === "TEACHER" ? "/teacher" : "/student";
  const dashboardLabel =
    user?.role === "TEACHER" ? "Vào trang Giáo viên" : "Vào trang Học sinh";

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-[#0b1120] dark:text-slate-100">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/85 backdrop-blur-md dark:border-slate-800/80 dark:bg-[#0b1120]/85">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
          <Link href="/" className="flex items-center gap-2.5 group">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white shadow-sm shadow-blue-600/25 transition group-hover:scale-[1.03]">
              <GraduationCap className="h-5 w-5" />
            </span>
            <div className="leading-tight">
              <span className="block text-lg font-extrabold tracking-tight text-slate-900 dark:text-white">
                Azuta
              </span>
              <span className="hidden text-[10px] font-medium text-slate-500 dark:text-slate-400 sm:block">
                Không quảng cáo
              </span>
            </div>
          </Link>

          <nav className="flex items-center gap-2 text-sm font-medium sm:gap-2.5">
            <ThemeToggle />
            <Link
              href="/huong-dan"
              className="rounded-lg px-3 py-2 text-slate-600 transition hover:bg-slate-100 hover:text-blue-600 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-blue-400"
            >
              Hướng dẫn
            </Link>
            {user ? (
              <Link
                href={dashboardHref}
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-white shadow-xs transition hover:bg-blue-700 sm:px-4"
              >
                <span>{dashboardLabel}</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            ) : (
              <>
                <Link
                  href="/login"
                  className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  Đăng nhập
                </Link>
                <Link
                  href="/register"
                  className="rounded-xl bg-blue-600 px-3.5 py-2 text-white shadow-xs transition hover:bg-blue-700 sm:px-4"
                >
                  Đăng ký
                </Link>
              </>
            )}
          </nav>
        </div>
      </header>

      <main>
        {/* Hero with subtle ambient backdrop */}
        <section className="relative overflow-hidden border-b border-slate-200/70 bg-gradient-to-b from-blue-50/70 via-white to-slate-50 dark:border-slate-800/70 dark:from-[#0f1c36] dark:via-[#0d1527] dark:to-[#0b1120]">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 left-1/2 h-80 w-[44rem] -translate-x-1/2 rounded-full bg-blue-400/15 blur-3xl dark:bg-blue-600/15"
          />

          <div className="relative mx-auto max-w-6xl px-4 py-10 sm:py-14">
            {user && (
              <div className="mb-8 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-blue-200/80 bg-blue-50/90 px-5 py-4 shadow-xs dark:border-blue-800/70 dark:bg-blue-950/50">
                <div className="flex items-center gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blue-600 text-sm font-bold text-white">
                    {(user.fullName || "U").trim().charAt(0).toUpperCase()}
                  </span>
                  <div>
                    <p className="text-sm font-bold text-blue-950 dark:text-blue-100">
                      Xin chào, {user.fullName || (user.role === "TEACHER" ? "Giáo viên" : "Học sinh")}!
                    </p>
                    <p className="text-xs text-blue-700 dark:text-blue-300">
                      Đang đăng nhập với vai trò{" "}
                      {user.role === "TEACHER" ? "Giáo viên" : "Học sinh"}.
                    </p>
                  </div>
                </div>
                <Link
                  href={dashboardHref}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-blue-700"
                >
                  {dashboardLabel}
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            )}

            <div className="grid items-center gap-10 lg:grid-cols-12">
              <div className="space-y-6 lg:col-span-7">
                <div className="inline-flex items-center gap-2 rounded-full border border-blue-200/80 bg-white/90 px-3.5 py-1.5 text-xs font-semibold text-blue-700 shadow-xs dark:border-blue-800/70 dark:bg-blue-950/60 dark:text-blue-300">
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Nền tảng học tập sạch · Miễn phí · Không quảng cáo</span>
                </div>

                <h1 className="text-3xl font-extrabold leading-[1.18] tracking-tight text-slate-900 dark:text-white sm:text-5xl">
                  Giao bài, chấm trực tiếp &amp; thi trực tuyến{" "}
                  <span className="bg-gradient-to-r from-blue-600 to-indigo-600 bg-clip-text text-transparent dark:from-blue-400 dark:to-indigo-400">
                    gọn nhẹ cho thầy và trò
                  </span>
                </h1>

                <p className="max-w-xl text-base leading-relaxed text-slate-600 dark:text-slate-300">
                  Tạo lớp từ file Excel trong 30 giây, tạo đề từ Word/PDF, giám sát toàn
                  màn hình lịch sự (nhắc nhở, không đuổi bài) và tự động xếp hạng theo
                  điểm số lẫn thời gian hoàn thành.
                </p>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  {user ? (
                    <Link
                      href={dashboardHref}
                      className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-6 py-3 text-sm font-semibold text-white shadow-md shadow-blue-600/20 transition hover:bg-blue-700"
                    >
                      <span>
                        {user.role === "TEACHER"
                          ? "Mở bảng điều khiển Giáo viên"
                          : "Mở góc Học sinh"}
                      </span>
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                  ) : (
                    <>
                      <Link
                        href="/register"
                        className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-6 py-3 text-sm font-semibold text-white shadow-md shadow-blue-600/20 transition hover:bg-blue-700"
                      >
                        <span>Bắt đầu miễn phí</span>
                        <ArrowRight className="h-4 w-4" />
                      </Link>
                      <Link
                        href="/login"
                        className="rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        Đã có tài khoản? Đăng nhập
                      </Link>
                    </>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-1 text-xs font-medium text-slate-600 dark:text-slate-400">
                  <span className="inline-flex items-center gap-1.5">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                    Hỗ trợ chế độ tối dễ nhìn
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <ShieldCheck className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                    Không cần webcam
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                    Không quảng cáo xen ngang
                  </span>
                </div>
              </div>

              <div className="lg:col-span-5">
                <QuickAccessBox />
              </div>
            </div>

            {/* Compact stats strip */}
            <div className="mt-12 grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
              {HIGHLIGHTS.map((item) => (
                <div
                  key={item.label}
                  className="rounded-2xl border border-slate-200/80 bg-white/85 px-4 py-3.5 shadow-xs dark:border-slate-800 dark:bg-slate-900/75"
                >
                  <div className="text-xl font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-2xl">
                    {item.value}
                  </div>
                  <div className="mt-0.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {item.label}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {item.note}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* How it works */}
        <section className="mx-auto max-w-6xl px-4 py-12 sm:py-14">
          <div className="mb-7 flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-xs font-bold tracking-wider text-blue-600 uppercase dark:text-blue-400">
                Quy trình gọn nhẹ
              </p>
              <h2 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                Sẵn sàng tổ chức lớp học trong 3 bước
              </h2>
            </div>
            <Link
              href="/huong-dan"
              className="inline-flex items-center gap-1 text-sm font-semibold text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300"
            >
              Xem hướng dẫn chi tiết
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            {STEPS.map((s) => (
              <div
                key={s.step}
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-blue-200 dark:border-slate-800 dark:bg-slate-900/80 dark:hover:border-blue-800"
              >
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-xs font-extrabold text-blue-600 dark:bg-blue-950/70 dark:text-blue-400">
                  {s.step}
                </span>
                <h3 className="mt-3 text-base font-bold text-slate-900 dark:text-white">
                  {s.title}
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                  {s.desc}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Feature grid */}
        <section className="mx-auto max-w-6xl px-4 pb-14">
          <div className="mb-7">
            <p className="text-xs font-bold tracking-wider text-blue-600 uppercase dark:text-blue-400">
              Tính năng chính
            </p>
            <h2 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              Đủ công cụ cho giáo viên và học sinh
            </h2>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            {FEATURES.map(({ title, desc, Icon, tone }) => (
              <div
                key={title}
                className="group rounded-2xl border border-slate-200 bg-white p-6 shadow-xs transition hover:border-slate-300 hover:shadow-md hover:shadow-slate-900/5 dark:border-slate-800 dark:bg-slate-900/80 dark:hover:border-slate-700"
              >
                <div
                  className={`flex h-11 w-11 items-center justify-center rounded-xl ${tone}`}
                >
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="mt-4 text-base font-bold text-slate-900 dark:text-white">
                  {title}
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                  {desc}
                </p>
              </div>
            ))}
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-200/80 bg-white py-6 dark:border-slate-800 dark:bg-[#0b1120]">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 text-xs text-slate-500 dark:text-slate-400">
          <div className="flex items-center gap-2">
            <span className="font-bold text-slate-800 dark:text-slate-200">Azuta</span>
            <span>·</span>
            <span>Công cụ học tập nội bộ dành cho trường học, không quảng cáo.</span>
          </div>
          <div className="flex items-center gap-4 font-medium">
            <Link
              href="/huong-dan"
              className="hover:text-blue-600 dark:hover:text-blue-400"
            >
              Hướng dẫn
            </Link>
            <Link
              href="/login"
              className="hover:text-blue-600 dark:hover:text-blue-400"
            >
              Đăng nhập
            </Link>
            <Link
              href="/register"
              className="hover:text-blue-600 dark:hover:text-blue-400"
            >
              Đăng ký
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
