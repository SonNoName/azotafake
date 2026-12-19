import Link from "next/link";
import {
  ArrowRight,
  BookOpenCheck,
  ClipboardCheck,
  FileSpreadsheet,
  GraduationCap,
  ShieldCheck,
  Trophy,
} from "lucide-react";
import { getSessionUser } from "@/lib/auth";
import { QuickAccessBox } from "@/components/ui/QuickAccessBox";
import { ThemeToggle } from "@/components/ui/ThemeToggle";

export const dynamic = "force-dynamic";

const FEATURES = [
  {
    title: "Lớp học Excel",
    note: "Mật khẩu 5 ký tự",
    Icon: FileSpreadsheet,
    tone: "from-sky-500/20 to-blue-500/20 text-blue-600 dark:from-sky-400/20 dark:to-blue-500/15 dark:text-sky-300",
  },
  {
    title: "Chấm bài tập",
    note: "Ảnh · PDF · Word",
    Icon: BookOpenCheck,
    tone: "from-emerald-500/20 to-teal-500/20 text-emerald-600 dark:from-emerald-400/20 dark:to-teal-500/15 dark:text-emerald-300",
  },
  {
    title: "Thi 3 dạng",
    note: "TN · Đ/S · TLN + Toán",
    Icon: ClipboardCheck,
    tone: "from-indigo-500/20 to-violet-500/20 text-indigo-600 dark:from-indigo-400/20 dark:to-violet-500/15 dark:text-indigo-300",
  },
  {
    title: "BXH & Giám sát",
    note: "Nhắc nhở · Điểm & giờ",
    Icon: Trophy,
    tone: "from-amber-500/20 to-orange-500/20 text-amber-600 dark:from-amber-400/20 dark:to-orange-500/15 dark:text-amber-300",
  },
];

export default async function HomePage() {
  const user = await getSessionUser();
  const dashboardHref = user?.role === "TEACHER" ? "/teacher" : "/student";
  const dashboardLabel =
    user?.role === "TEACHER" ? "Vào trang Giáo viên" : "Vào trang Học sinh";

  return (
    <div className="relative flex min-h-screen flex-col overflow-x-clip bg-[#edf3ff] text-slate-900 dark:bg-[#060b16] dark:text-slate-100">
      {/* Soft ambient liquid orbs */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-32 left-[8%] h-[28rem] w-[28rem] rounded-full bg-sky-400/35 blur-[90px] dark:bg-sky-500/20" />
        <div className="absolute top-[12%] right-[6%] h-[26rem] w-[26rem] rounded-full bg-indigo-400/30 blur-[95px] dark:bg-indigo-600/20" />
        <div className="absolute -bottom-28 left-[35%] h-[24rem] w-[30rem] rounded-full bg-cyan-300/25 blur-[90px] dark:bg-cyan-500/12" />
      </div>

      {/* Liquid Glass Header */}
      <header className="sticky top-0 z-30 border-b border-white/70 bg-white/55 backdrop-blur-2xl dark:border-white/10 dark:bg-slate-950/50">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
          <Link href="/" className="group flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 via-blue-500 to-indigo-600 text-white shadow-md shadow-blue-600/25 transition group-hover:scale-[1.04]">
              <GraduationCap className="h-5 w-5" />
            </span>
            <span className="text-lg font-extrabold tracking-tight text-slate-900 dark:text-white">
              Azuta
            </span>
          </Link>

          <nav className="flex items-center gap-2 text-sm font-medium sm:gap-2.5">
            <ThemeToggle />
            <Link
              href="/huong-dan"
              className="rounded-xl px-3 py-1.5 text-slate-700 transition hover:bg-white/70 hover:text-blue-600 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-blue-400"
            >
              Hướng dẫn
            </Link>
            {user ? (
              <Link
                href={dashboardHref}
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-3.5 py-1.5 text-white shadow-md shadow-blue-600/25 transition hover:brightness-110 sm:px-4"
              >
                <span>{dashboardLabel}</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            ) : (
              <>
                <Link
                  href="/login"
                  className="rounded-xl border border-white/80 bg-white/65 px-3.5 py-1.5 text-slate-700 shadow-xs backdrop-blur-md transition hover:bg-white/90 dark:border-white/15 dark:bg-white/8 dark:text-slate-200 dark:hover:bg-white/15"
                >
                  Đăng nhập
                </Link>
                <Link
                  href="/register"
                  className="rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-3.5 py-1.5 text-white shadow-md shadow-blue-600/25 transition hover:brightness-110 sm:px-4"
                >
                  Đăng ký
                </Link>
              </>
            )}
          </nav>
        </div>
      </header>

      <main className="relative mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-4 py-10 sm:py-14">
        <div className="grid items-center gap-8 lg:grid-cols-12 lg:gap-10">
          {/* Minimal Hero */}
          <div className="space-y-6 lg:col-span-7">
            <div className="inline-flex items-center gap-2 rounded-full border border-white/80 bg-white/60 px-3.5 py-1.5 text-xs font-semibold text-blue-700 shadow-xs ring-1 ring-inset ring-white/60 backdrop-blur-xl dark:border-blue-400/25 dark:bg-blue-500/12 dark:text-blue-300 dark:ring-white/5">
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>Miễn phí · Không quảng cáo</span>
            </div>

            <h1 className="text-4xl font-extrabold leading-[1.12] tracking-tight text-slate-900 dark:text-white sm:text-5xl lg:text-[3.35rem]">
              Giao bài &amp; thi{" "}
              <span className="bg-gradient-to-r from-blue-600 via-sky-500 to-indigo-600 bg-clip-text text-transparent dark:from-sky-400 dark:via-blue-400 dark:to-indigo-400">
                gọn nhẹ
              </span>
            </h1>

            <p className="max-w-md text-base leading-relaxed text-slate-600 dark:text-slate-300">
              Lớp Excel, đề Word/PDF, chấm tự động 3 dạng.
            </p>

            {user ? (
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link
                  href={dashboardHref}
                  className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-blue-600 to-indigo-600 px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-blue-600/25 transition hover:brightness-110"
                >
                  <span>{dashboardLabel}</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <span className="inline-flex items-center gap-2 rounded-2xl border border-white/75 bg-white/55 px-4 py-2.5 text-xs font-semibold text-slate-700 backdrop-blur-xl dark:border-white/12 dark:bg-white/8 dark:text-slate-200">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-blue-600 text-[11px] font-bold text-white">
                    {(user.fullName || "U").trim().charAt(0).toUpperCase()}
                  </span>
                  {user.fullName || (user.role === "TEACHER" ? "Giáo viên" : "Học sinh")}
                </span>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link
                  href="/register"
                  className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-blue-600 to-indigo-600 px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-blue-600/25 transition hover:brightness-110"
                >
                  <span>Bắt đầu</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  href="/login"
                  className="rounded-2xl border border-white/80 bg-white/60 px-5 py-3 text-sm font-semibold text-slate-800 shadow-sm ring-1 ring-inset ring-white/60 backdrop-blur-xl transition hover:bg-white/85 dark:border-white/15 dark:bg-white/8 dark:text-slate-100 dark:ring-white/5 dark:hover:bg-white/15"
                >
                  Đăng nhập
                </Link>
              </div>
            )}

            <div className="flex flex-wrap gap-2 pt-1 text-xs font-medium text-slate-700 dark:text-slate-300">
              <span className="rounded-full border border-white/75 bg-white/55 px-3 py-1 backdrop-blur-lg dark:border-white/10 dark:bg-white/6">
                TN · Đ/S · TLN
              </span>
              <span className="rounded-full border border-white/75 bg-white/55 px-3 py-1 backdrop-blur-lg dark:border-white/10 dark:bg-white/6">
                Không webcam
              </span>
              <span className="rounded-full border border-white/75 bg-white/55 px-3 py-1 backdrop-blur-lg dark:border-white/10 dark:bg-white/6">
                Hỗ trợ Dark Mode
              </span>
            </div>
          </div>

          {/* Liquid Glass Quick Access Card */}
          <div className="lg:col-span-5">
            <QuickAccessBox />
          </div>
        </div>

        {/* Compact Glass Feature Strip */}
        <section className="mt-10 grid grid-cols-2 gap-3 sm:mt-12 sm:grid-cols-4 sm:gap-4">
          {FEATURES.map(({ title, note, Icon, tone }) => (
            <div
              key={title}
              className="group rounded-2xl border border-white/75 bg-white/55 p-4 shadow-[0_8px_28px_rgba(15,23,42,0.06)] ring-1 ring-inset ring-white/60 backdrop-blur-2xl transition duration-200 hover:-translate-y-0.5 hover:bg-white/70 dark:border-white/12 dark:bg-slate-900/50 dark:shadow-[0_10px_32px_rgba(0,0,0,0.35)] dark:ring-white/6 dark:hover:bg-slate-900/65"
            >
              <div
                className={`flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br ${tone}`}
              >
                <Icon className="h-4 w-4" />
              </div>
              <h2 className="mt-3 text-sm font-bold text-slate-900 dark:text-white">
                {title}
              </h2>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                {note}
              </p>
            </div>
          ))}
        </section>
      </main>

      {/* Minimal Glass Footer */}
      <footer className="relative border-t border-white/60 bg-white/40 py-4 backdrop-blur-xl dark:border-white/8 dark:bg-slate-950/35">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 text-xs text-slate-600 dark:text-slate-400">
          <div className="flex items-center gap-2">
            <span className="font-bold text-slate-900 dark:text-slate-100">Azuta</span>
            <span>·</span>
            <span>Không quảng cáo</span>
          </div>
          <div className="flex items-center gap-4 font-medium">
            <Link
              href="/huong-dan"
              className="transition hover:text-blue-600 dark:hover:text-blue-400"
            >
              Hướng dẫn
            </Link>
            {user ? (
              <Link
                href={dashboardHref}
                className="transition hover:text-blue-600 dark:hover:text-blue-400"
              >
                {dashboardLabel}
              </Link>
            ) : (
              <>
                <Link
                  href="/login"
                  className="transition hover:text-blue-600 dark:hover:text-blue-400"
                >
                  Đăng nhập
                </Link>
                <Link
                  href="/register"
                  className="transition hover:text-blue-600 dark:hover:text-blue-400"
                >
                  Đăng ký
                </Link>
              </>
            )}
          </div>
        </div>
      </footer>
    </div>
  );
}
