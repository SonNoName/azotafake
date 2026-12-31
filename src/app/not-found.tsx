import Link from "next/link";

export default function NotFound() {
  return (
    <main className="bg-azota-ambient flex min-h-[calc(100vh-2.5rem)] items-center justify-center px-4 py-12">
      <div className="glass-card w-full max-w-md rounded-3xl border p-8 text-center">
        <p className="text-xs font-bold tracking-widest text-blue-600 uppercase dark:text-sky-400">
          404
        </p>
        <h1 className="mt-2 text-2xl font-extrabold text-slate-900 dark:text-white">
          Không tìm thấy trang
        </h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
          Đường dẫn bạn truy cập không tồn tại hoặc đã được thay đổi.
        </p>
        <div className="mt-6 flex justify-center">
          <Link
            href="/"
            className="inline-flex min-h-11 items-center justify-center rounded-2xl bg-gradient-to-r from-blue-600 to-indigo-600 px-6 py-2.5 text-sm font-semibold text-white shadow-sm shadow-blue-600/25 transition hover:brightness-110"
          >
            Về trang chủ
          </Link>
        </div>
      </div>
    </main>
  );
}
