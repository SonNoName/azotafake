import Link from "next/link";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { LogoutButton } from "@/components/ui/LogoutButton";
import { ThemeToggle } from "@/components/ui/ThemeToggle";

export const dynamic = "force-dynamic";

export default async function StudentLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getSessionUser();
  if (!user) {
    redirect("/login");
  }
  if (user.role !== "STUDENT") {
    redirect("/teacher");
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex flex-wrap items-center gap-6">
            <Link href="/student" className="text-lg font-bold text-blue-600">
              Azuta Học sinh
            </Link>
            <nav className="flex flex-wrap items-center gap-1.5 text-sm font-medium text-slate-600">
              {[
                { href: "/student", label: "Tổng quan" },
                { href: "/student/history", label: "Lịch sử làm bài" },
                { href: "/student/classes/join", label: "Tham gia lớp" },
                { href: "/huong-dan", label: "Hướng dẫn" },
              ].map((tab) => (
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
          <div className="flex items-center gap-3">
            <ThemeToggle />
            <span className="text-sm font-medium text-slate-700">
              {user.fullName || "Học sinh"}
            </span>
            <LogoutButton />
          </div>
        </div>
      </header>
      <div>{children}</div>
    </div>
  );
}
