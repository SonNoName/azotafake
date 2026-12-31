import Link from "next/link";
import { redirect } from "next/navigation";
import { Menu } from "lucide-react";
import { getSessionUser } from "@/lib/auth";
import { AccountSettingsModal } from "@/components/ui/AccountSettingsModal";
import { LogoutButton } from "@/components/ui/LogoutButton";
import { ThemeToggle } from "@/components/ui/ThemeToggle";

export const dynamic = "force-dynamic";

const TEACHER_TABS = [
  { href: "/teacher", label: "Tổng quan" },
  { href: "/teacher/homework", label: "Bài tập" },
  { href: "/teacher/exams", label: "Đề thi" },
  { href: "/teacher/classes", label: "Quản lý lớp" },
  { href: "/huong-dan", label: "Hướng dẫn" },
];

export default async function TeacherLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getSessionUser();
  if (!user) {
    redirect("/login");
  }
  if (user.role !== "TEACHER") {
    redirect("/student");
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white print:hidden">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-3 py-2.5 sm:px-4">
          <div className="flex min-w-0 items-center gap-5">
            <Link
              href="/teacher"
              className="truncate text-base font-bold text-blue-600 sm:text-lg dark:text-sky-400"
            >
              Azuta Giáo viên
            </Link>
            <nav className="hidden items-center gap-1 text-sm font-medium text-slate-600 md:flex">
              {TEACHER_TABS.map((tab) => (
                <Link
                  key={tab.href}
                  href={tab.href}
                  className="inline-flex min-h-[42px] items-center rounded-xl px-3.5 py-2 transition hover:bg-slate-100/80 hover:text-blue-600"
                >
                  {tab.label}
                </Link>
              ))}
            </nav>
          </div>

          <div className="hidden shrink-0 items-center gap-3 md:flex">
            <ThemeToggle />
            <AccountSettingsModal initialFullName={user.fullName || "Giáo viên"} />
            <LogoutButton />
          </div>

          <div className="flex shrink-0 items-center gap-1.5 md:hidden">
            <ThemeToggle />
            <details className="relative">
              <summary
                aria-label="Mở menu điều hướng"
                className="inline-flex min-h-11 min-w-11 cursor-pointer list-none items-center justify-center rounded-xl border border-slate-300 bg-white px-2.5 text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:bg-slate-900/70 dark:text-slate-100 [&::-webkit-details-marker]:hidden"
              >
                <Menu className="h-5 w-5" />
              </summary>
              <div className="absolute right-0 top-full z-40 mt-2 w-64 rounded-2xl border border-slate-200/90 bg-white/95 p-2 shadow-xl backdrop-blur-xl dark:border-white/15 dark:bg-slate-900/95">
                <div className="border-b border-slate-100 pb-2 dark:border-white/10">
                  <AccountSettingsModal
                    initialFullName={user.fullName || "Giáo viên"}
                    triggerClassName="flex min-h-11 w-full items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-left text-sm font-semibold text-slate-800 hover:bg-slate-100 dark:border-white/10 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
                  />
                </div>
                <nav className="mt-1 flex flex-col gap-0.5 text-sm font-medium text-slate-700 dark:text-slate-200">
                  {TEACHER_TABS.map((tab) => (
                    <Link
                      key={tab.href}
                      href={tab.href}
                      className="flex min-h-11 items-center rounded-xl px-3 py-2 hover:bg-slate-100/80 hover:text-blue-600"
                    >
                      {tab.label}
                    </Link>
                  ))}
                </nav>
                <div className="mt-2 border-t border-slate-100 pt-2 dark:border-white/10">
                  <LogoutButton className="inline-flex min-h-11 w-full items-center justify-center rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-white/15 dark:bg-slate-800 dark:text-slate-100" />
                </div>
              </div>
            </details>
          </div>
        </div>
      </header>
      <div>{children}</div>
    </div>
  );
}
