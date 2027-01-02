"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { FolderTree } from "@/components/ui/FolderTree";

interface ExamListItem {
  id: string;
  slug: string;
  title: string;
  mode: "PARSED" | "PDF_SHEET";
  folderId: string | null;
  durationMinutes: number;
  totalPoints: number;
  isPublished: boolean;
  createdAt: string;
  _count?: {
    questions: number;
    attempts: number;
  };
}

export default function TeacherExamsPage() {
  const [exams, setExams] = useState<ExamListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const loadExams = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/exams", { cache: "no-store" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error ?? "Không tải được danh sách đề thi.");
        return;
      }
      const data = await res.json();
      setExams(Array.isArray(data.exams) ? data.exams : []);
    } catch {
      setError("Lỗi kết nối khi tải danh sách đề thi.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadExams();
  }, [loadExams]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return exams.filter((e) => {
      if (selectedFolderId !== null && e.folderId !== selectedFolderId) return false;
      if (q && !e.title.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [exams, selectedFolderId, query]);

  async function handleDelete(exam: ExamListItem) {
    if (deletingId) return;
    if (!window.confirm(`Xóa đề thi "${exam.title}"? Thao tác này không thể hoàn tác.`)) return;
    setError("");
    setDeletingId(exam.id);
    try {
      const res = await fetch(`/api/exams/${exam.id}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error ?? "Không thể xóa đề thi.");
        return;
      }
      setExams((prev) => prev.filter((item) => item.id !== exam.id));
    } catch {
      setError("Lỗi kết nối khi xóa đề thi.");
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950">
      <header className="border-b border-slate-200 bg-white dark:border-white/10 dark:bg-slate-900/75 dark:backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-6 py-3">
          <nav className="flex items-center gap-6 text-sm font-medium">
            <Link
              href="/teacher/classes"
              className="text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
            >
              Lớp học
            </Link>
            <Link
              href="/teacher/homework"
              className="text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
            >
              Bài tập
            </Link>
            <Link
              href="/teacher/exams"
              className="font-semibold text-blue-600 dark:text-sky-400"
            >
              Đề thi
            </Link>
          </nav>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/teacher/exams/new?flow=bank"
              className="inline-flex min-h-11 items-center rounded-xl border border-blue-200 bg-blue-50 px-4 py-2 text-sm font-medium text-blue-700 hover:bg-blue-100 dark:border-sky-400/30 dark:bg-sky-500/15 dark:text-sky-200 dark:hover:bg-sky-500/25"
            >
              Ghép từ đề cũ
            </Link>
            <Link
              href="/teacher/exams/new"
              className="inline-flex min-h-11 items-center rounded-xl bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 dark:bg-sky-600 dark:hover:bg-sky-500"
            >
              + Tạo đề thi mới
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto grid max-w-6xl grid-cols-1 gap-6 p-6 md:grid-cols-[260px_1fr]">
        <aside className="self-start rounded-xl border border-slate-200 bg-white p-4 dark:border-white/12 dark:bg-slate-900/70">
          <FolderTree
            type="EXAM"
            selectedFolderId={selectedFolderId}
            onSelectFolder={setSelectedFolderId}
          />
        </aside>

        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
              Ngân hàng Đề thi
            </h1>
            <input
              type="search"
              aria-label="Tìm theo tên đề thi"
              placeholder="Tìm theo tên đề thi..."
              className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm sm:w-64 dark:border-white/15 dark:bg-slate-950/75 dark:text-slate-100 dark:placeholder:text-slate-400"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>

          {error && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-950/45 dark:text-red-300"
            >
              <span>{error}</span>
              <button
                type="button"
                onClick={() => void loadExams()}
                className="font-semibold underline"
              >
                Thử lại
              </button>
            </div>
          )}

          {loading ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 dark:border-white/12 dark:bg-slate-900/70 dark:text-slate-300">
              Đang tải danh sách đề thi...
            </div>
          ) : filtered.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500 dark:border-white/15 dark:bg-slate-900/70 dark:text-slate-300">
              <p className="mb-3">Chưa có đề thi nào trong mục này.</p>
              <Link
                href="/teacher/exams/new"
                className="inline-flex min-h-11 items-center rounded-xl bg-blue-600 px-4 py-2 font-medium text-white hover:bg-blue-700 dark:bg-sky-600 dark:hover:bg-sky-500"
              >
                Tạo đề thi đầu tiên
              </Link>
            </div>
          ) : (
            <div className="grid gap-3">
              {filtered.map((exam) => (
                <article
                  key={exam.id}
                  className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-white/12 dark:bg-slate-900/70"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/teacher/exams/${exam.id}`}
                        className="text-base font-semibold text-slate-900 hover:text-blue-600 dark:text-white dark:hover:text-sky-400"
                      >
                        {exam.title}
                      </Link>
                      <span
                        className={`rounded px-2 py-0.5 text-xs font-medium ${
                          exam.isPublished
                            ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                            : "bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300"
                        }`}
                      >
                        {exam.isPublished ? "Đã xuất bản" : "Bản nháp"}
                      </span>
                      <span className="rounded bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700 dark:bg-sky-500/15 dark:text-sky-300">
                        {exam.mode === "PDF_SHEET" ? "Phiếu PDF chia đôi" : "Tách câu"}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {exam._count?.questions ?? 0} câu hỏi · {exam.durationMinutes} phút · Thang{" "}
                      {exam.totalPoints} điểm · {exam._count?.attempts ?? 0} lượt làm · Mã:{" "}
                      <span className="font-mono">{exam.slug}</span>
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <Link
                      href={`/teacher/exams/${exam.id}`}
                      className="inline-flex min-h-11 items-center rounded-xl border border-slate-300 px-4 py-2 font-medium text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
                    >
                      Chỉnh sửa &amp; QR
                    </Link>
                    <Link
                      href={`/teacher/exams/${exam.id}/results`}
                      className="inline-flex min-h-11 items-center rounded-xl border border-blue-200 bg-blue-50 px-4 py-2 font-medium text-blue-700 hover:bg-blue-100 dark:border-sky-400/30 dark:bg-sky-500/15 dark:text-sky-200 dark:hover:bg-sky-500/25"
                    >
                      Kết quả
                    </Link>
                    <button
                      type="button"
                      disabled={deletingId === exam.id}
                      onClick={() => handleDelete(exam)}
                      className="inline-flex min-h-11 items-center rounded-xl border border-red-200 px-4 py-2 font-medium text-red-600 hover:bg-red-50 disabled:opacity-50 dark:border-red-500/30 dark:bg-red-500/10 dark:text-rose-300 dark:hover:bg-red-500/20"
                    >
                      {deletingId === exam.id ? "Đang xóa..." : "Xóa"}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
