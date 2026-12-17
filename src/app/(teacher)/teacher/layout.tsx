import Link from "next/link";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { LogoutButton } from "@/components/ui/LogoutButton";
import { ThemeToggle } from "@/components/ui/ThemeToggle";

export const dynamic = "force-dynamic";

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
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex flex-wrap items-center gap-6">
            <Link href="/teacher" className="text-lg font-bold text-blue-600">
              Azota Giáo viên
            </Link>
            <nav className="flex flex-wrap items-center gap-4 text-sm font-medium text-slate-600">
              <Link href="/teacher" className="hover:text-blue-600">
                Tổng quan
              </Link>
              <Link href="/teacher/homework" className="hover:text-blue-600">
                Bài tập
              </Link>
              <Link href="/teacher/exams" className="hover:text-blue-600">
                Đề thi
              </Link>
              <Link href="/teacher/classes" className="hover:text-blue-600">
                Quản lý lớp
              </Link>
              <Link href="/huong-dan" className="hover:text-blue-600">
                Hướng dẫn
              </Link>
            </nav>
          </div>
          <div className="flex items-center gap-3">
            <ThemeToggle />
            <span className="text-sm font-medium text-slate-700">
              {user.fullName || "Giáo viên"}
            </span>
            <LogoutButton />
          </div>
        </div>
      </header>
      <div>{children}</div>
    </div>
  );
}
