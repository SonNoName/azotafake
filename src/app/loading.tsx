export default function Loading() {
  return (
    <main className="bg-azota-ambient flex min-h-[calc(100vh-2.5rem)] items-center justify-center px-4 py-12">
      <div
        role="status"
        aria-live="polite"
        className="glass-card flex items-center gap-3 rounded-2xl border px-5 py-3.5 text-sm font-medium text-slate-700 dark:text-slate-200"
      >
        <span
          aria-hidden="true"
          className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-blue-600 border-t-transparent dark:border-sky-400 dark:border-t-transparent"
        />
        <span>Đang tải...</span>
      </div>
    </main>
  );
}
