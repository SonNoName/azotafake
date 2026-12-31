"use client";

import Link from "next/link";
import { useEffect } from "react";

export default function GlobalAppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("App route error:", error);
  }, [error]);

  return (
    <main className="bg-azota-ambient flex min-h-[calc(100vh-2.5rem)] items-center justify-center px-4 py-12">
      <div className="glass-card w-full max-w-md rounded-3xl border p-8 text-center">
        <p className="text-xs font-bold tracking-widest text-rose-600 uppercase dark:text-rose-400">
          Sự cố hệ thống
        </p>
        <h1 className="mt-2 text-2xl font-extrabold text-slate-900 dark:text-white">
          Đã xảy ra lỗi
        </h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
          Trang gặp lỗi tạm thời khi tải dữ liệu. Vui lòng thử lại hoặc quay về trang chủ.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => reset()}
            className="inline-flex min-h-11 items-center justify-center rounded-2xl bg-gradient-to-r from-blue-600 to-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm shadow-blue-600/25 transition hover:brightness-110"
          >
            Thử lại
          </button>
          <Link
            href="/"
            className="inline-flex min-h-11 items-center justify-center rounded-2xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-white/15 dark:bg-slate-900/70 dark:text-slate-100 dark:hover:bg-slate-800/80"
          >
            Về trang chủ
          </Link>
        </div>
      </div>
    </main>
  );
}
