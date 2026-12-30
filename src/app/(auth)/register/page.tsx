"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ThemeToggle } from "@/components/ui/ThemeToggle";

function resolveSafePostAuthPath(nextParam: string | null, role: string): string {
  const fallback = role === "TEACHER" ? "/teacher" : "/student";
  if (!nextParam) return fallback;
  const trimmed = nextParam.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.includes("\\")) {
    return fallback;
  }
  if (trimmed.startsWith("/api/") || trimmed.startsWith("/login") || trimmed.startsWith("/register")) {
    return fallback;
  }
  if (role === "STUDENT" && trimmed.startsWith("/teacher")) return fallback;
  if (role === "TEACHER" && trimmed.startsWith("/student")) return fallback;
  return trimmed;
}

export default function RegisterPage() {
  const router = useRouter();
  const [nextParam, setNextParam] = useState<string | null>(null);
  const [role, setRole] = useState<"STUDENT" | "TEACHER">("STUDENT");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    try {
      setNextParam(new URLSearchParams(window.location.search).get("next"));
    } catch {
      setNextParam(null);
    }
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          role,
          fullName,
          email: email || undefined,
          phone: phone || undefined,
          password,
          inviteCode: role === "TEACHER" ? inviteCode : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Đăng ký thất bại.");
        return;
      }
      router.push(resolveSafePostAuthPath(nextParam, data.user.role));
      router.refresh();
    } catch {
      setError("Không thể kết nối máy chủ.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-8 dark:bg-transparent">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm backdrop-blur-md dark:border-white/12 dark:bg-slate-900/70 dark:text-slate-100">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Đăng ký tài khoản</h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Chọn vai trò của bạn để tiếp tục</p>
          </div>
          <ThemeToggle />
        </div>

        <div className="mt-5 grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1 dark:border dark:border-white/10 dark:bg-white/[0.06]">
          <button
            type="button"
            onClick={() => setRole("STUDENT")}
            className={`min-h-[42px] rounded-lg py-2 text-sm font-medium transition ${
              role === "STUDENT"
                ? "bg-white text-blue-600 shadow-sm dark:border dark:border-sky-400/30 dark:bg-sky-500/20 dark:text-sky-200"
                : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
            }`}
          >
            Tôi là học sinh
          </button>
          <button
            type="button"
            onClick={() => setRole("TEACHER")}
            className={`min-h-[42px] rounded-lg py-2 text-sm font-medium transition ${
              role === "TEACHER"
                ? "bg-white text-blue-600 shadow-sm dark:border dark:border-sky-400/30 dark:bg-sky-500/20 dark:text-sky-200"
                : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
            }`}
          >
            Tôi là giáo viên
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label
              htmlFor="register-fullname"
              className="block text-sm font-medium text-slate-700 dark:text-slate-200"
            >
              Họ và tên
            </label>
            <input
              id="register-fullname"
              name="fullName"
              type="text"
              autoComplete="name"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Nguyễn Văn An"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none dark:border-white/15 dark:bg-slate-950/75 dark:text-slate-100 dark:placeholder:text-slate-400 dark:focus:border-sky-400"
            />
          </div>

          <div>
            <label
              htmlFor="register-email"
              className="block text-sm font-medium text-slate-700 dark:text-slate-200"
            >
              Email
            </label>
            <input
              id="register-email"
              name="email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="email@example.com"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none dark:border-white/15 dark:bg-slate-950/75 dark:text-slate-100 dark:placeholder:text-slate-400 dark:focus:border-sky-400"
            />
          </div>

          <div>
            <label
              htmlFor="register-phone"
              className="block text-sm font-medium text-slate-700 dark:text-slate-200"
            >
              Số điện thoại (tùy chọn nếu đã nhập email)
            </label>
            <input
              id="register-phone"
              name="phone"
              type="tel"
              autoComplete="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="0912345678"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none dark:border-white/15 dark:bg-slate-950/75 dark:text-slate-100 dark:placeholder:text-slate-400 dark:focus:border-sky-400"
            />
          </div>

          <div>
            <label
              htmlFor="register-password"
              className="block text-sm font-medium text-slate-700 dark:text-slate-200"
            >
              Mật khẩu (tối thiểu 6 ký tự)
            </label>
            <input
              id="register-password"
              name="password"
              type="password"
              autoComplete="new-password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none dark:border-white/15 dark:bg-slate-950/75 dark:text-slate-100 dark:placeholder:text-slate-400 dark:focus:border-sky-400"
            />
          </div>

          {role === "TEACHER" && (
            <div>
              <label
                htmlFor="register-invite"
                className="block text-sm font-medium text-slate-700 dark:text-slate-200"
              >
                Mã mời giáo viên
              </label>
              <input
                id="register-invite"
                name="inviteCode"
                type="password"
                autoComplete="off"
                required
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value)}
                placeholder="Nhập mã mời được cấp"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none dark:border-white/15 dark:bg-slate-950/75 dark:text-slate-100 dark:placeholder:text-slate-400 dark:focus:border-sky-400"
              />
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:border dark:border-red-500/30 dark:bg-red-950/50 dark:text-red-300"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="min-h-[44px] w-full rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
          >
            {loading ? "Đang tạo tài khoản..." : "Đăng ký"}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-slate-600 dark:text-slate-300">
          Đã có tài khoản?{" "}
          <Link
            href={nextParam ? `/login?next=${encodeURIComponent(nextParam)}` : "/login"}
            className="font-medium text-blue-600 hover:underline dark:text-sky-400"
          >
            Đăng nhập
          </Link>
        </p>
      </div>
    </main>
  );
}
