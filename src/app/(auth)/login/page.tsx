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

export default function LoginPage() {
  const router = useRouter();
  const [nextParam, setNextParam] = useState<string | null>(null);
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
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
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Đăng nhập thất bại.");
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
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 dark:bg-transparent">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm backdrop-blur-md dark:border-white/12 dark:bg-slate-900/70 dark:text-slate-100">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Đăng nhập Azuta</h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Dành cho giáo viên và học sinh
            </p>
          </div>
          <ThemeToggle />
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label
              htmlFor="login-identifier"
              className="block text-sm font-medium text-slate-700 dark:text-slate-200"
            >
              Tên đăng nhập, Email hoặc Số điện thoại
            </label>
            <input
              id="login-identifier"
              name="identifier"
              type="text"
              autoComplete="username"
              required
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="az8k2p-01, email@example.com hoặc 0912345678"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none dark:border-white/15 dark:bg-slate-950/75 dark:text-slate-100 dark:placeholder:text-slate-400 dark:focus:border-sky-400"
            />
          </div>

          <div>
            <label
              htmlFor="login-password"
              className="block text-sm font-medium text-slate-700 dark:text-slate-200"
            >
              Mật khẩu
            </label>
            <input
              id="login-password"
              name="password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none dark:border-white/15 dark:bg-slate-950/75 dark:text-slate-100 dark:placeholder:text-slate-400 dark:focus:border-sky-400"
            />
          </div>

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
            {loading ? "Đang đăng nhập..." : "Đăng nhập"}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-slate-600 dark:text-slate-300">
          Chưa có tài khoản?{" "}
          <Link
            href={nextParam ? `/register?next=${encodeURIComponent(nextParam)}` : "/register"}
            className="font-medium text-blue-600 hover:underline dark:text-sky-400"
          >
            Đăng ký ngay
          </Link>
        </p>
      </div>
    </main>
  );
}
