import Link from "next/link";
import { ArrowRight, GraduationCap } from "lucide-react";
import { getSessionUser } from "@/lib/auth";
import { getStudentStreak, type StreakSummary } from "@/lib/streak";
import { QuickAccessBox } from "@/components/ui/QuickAccessBox";
import { GreetingBanner } from "@/components/ui/GreetingBanner";
import { StreakCard } from "@/components/ui/StreakCard";
import { ThemeToggle } from "@/components/ui/ThemeToggle";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const user = await getSessionUser();
  let streak: StreakSummary | null = null;
  if (user?.role === "STUDENT") {
    try {
      streak = await getStudentStreak(user.userId);
    } catch {
      streak = null;
    }
  }
  const dashboardHref = user?.role === "TEACHER" ? "/teacher" : "/student";
  const dashboardLabel =
    user?.role === "TEACHER" ? "Vào trang Giáo viên" : "Vào trang Học sinh";

  return (
    <div className="bg-azota-ambient flex min-h-[calc(100vh-2.5rem)] flex-col text-slate-900 dark:text-slate-100">
      <header className="glass-header sticky top-0 z-30 border-b">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3">
          <Link href="/" className="group flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white shadow-sm shadow-blue-600/25 transition group-hover:scale-[1.03]">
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
              className="inline-flex min-h-[42px] items-center rounded-xl px-3.5 py-2 text-slate-700 transition hover:bg-white/75 hover:text-blue-600 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-blue-400"
            >
              Hướng dẫn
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

      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col justify-center gap-8 px-4 py-8 sm:py-12">
        <GreetingBanner userName={user?.fullName ?? null} />

        <div className="grid w-full items-center gap-8 lg:grid-cols-12 lg:gap-10">
          <div className="space-y-5 lg:col-span-6">
            <h1 className="text-4xl font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-5xl">
              Azuta
            </h1>
            <p className="text-base text-slate-600 dark:text-slate-300">
              Giao bài &amp; thi trực tuyến
            </p>

            {user ? (
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link
                  href={dashboardHref}
                  className="inline-flex min-h-[46px] items-center gap-2 rounded-2xl bg-gradient-to-r from-blue-600 to-indigo-600 px-6 py-3 text-sm font-semibold text-white shadow-md shadow-blue-600/25 transition hover:brightness-110"
                >
                  <span>{dashboardLabel}</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <span className="glass-card inline-flex items-center gap-2 rounded-2xl border px-3.5 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-blue-600 text-[11px] font-bold text-white">
                    {(user.fullName || "U").trim().charAt(0).toUpperCase()}
                  </span>
                  {user.fullName || (user.role === "TEACHER" ? "Giáo viên" : "Học sinh")}
                </span>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link
                  href="/login"
                  className="inline-flex min-h-[46px] items-center gap-2 rounded-2xl bg-gradient-to-r from-blue-600 to-indigo-600 px-6 py-3 text-sm font-semibold text-white shadow-md shadow-blue-600/25 transition hover:brightness-110"
                >
                  <span>Đăng nhập</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  href="/register"
                  className="glass-card inline-flex min-h-[46px] items-center rounded-2xl border px-5 py-3 text-sm font-semibold text-slate-800 transition hover:bg-white dark:text-slate-100 dark:hover:bg-white/15"
                >
                  Đăng ký
                </Link>
              </div>
            )}

            {streak ? <StreakCard streak={streak} /> : null}
          </div>

          <div className="lg:col-span-6">
            <QuickAccessBox />
          </div>
        </div>
      </main>
    </div>
  );
}
