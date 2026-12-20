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

  const loadExams = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/exams");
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
    if (!window.confirm(`Xóa đề thi "${exam.title}"? Thao tác này không thể hoàn tác.`)) return;
    const res = await fetch(`/api/exams/${exam.id}`, { method: "DELETE" });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.error ?? "Không thể xóa đề thi.");
      return;
    }
    setExams((prev) => prev.filter((item) => item.id !== exam.id));
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-3">
          <nav className="flex items-center gap-6 text-sm font-medium">
            <Link href="/teacher/classes" className="text-slate-600 hover:text-slate-900">
              Lớp học
            </Link>
            <Link href="/teacher/homework" className="text-slate-600 hover:text-slate-900">
              Bài tập
            </Link>
            <Link href="/teacher/exams" className="font-semibold text-blue-600">
              Đề thi
            </Link>
          </nav>
          <Link
            href="/teacher/exams/new"
            className="inline-flex min-h-[42px] items-center rounded-xl bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
          >
            + Tạo đề thi mới
          </Link>
        </div>
      </header>

      <main className="mx-auto grid max-w-6xl grid-cols-1 gap-6 p-6 md:grid-cols-[260px_1fr]">
        <aside className="rounded-xl border border-slate-200 bg-white p-4">
          <FolderTree
            type="EXAM"
            selectedFolderId={selectedFolderId}
            onSelectFolder={setSelectedFolderId}
          />
        </aside>

        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-2xl font-bold text-slate-900">Ngân hàng Đề thi</h1>
            <input
              type="search"
              placeholder="Tìm theo tên đề thi..."
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm sm:w-64"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>

          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">
              {error}
            </div>
          )}

          {loading ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
              Đang tải danh sách đề thi...
            </div>
          ) : filtered.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
              <p className="mb-3">Chưa có đề thi nào trong mục này.</p>
              <Link
                href="/teacher/exams/new"
                className="inline-block rounded-lg bg-blue-600 px-4 py-2 text-white hover:bg-blue-700"
              >
                Tạo đề thi đầu tiên
              </Link>
            </div>
          ) : (
            <div className="grid gap-3">
              {filtered.map((exam) => (
                <article
                  key={exam.id}
                  className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-xs"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/teacher/exams/${exam.id}`}
                        className="text-base font-semibold text-slate-900 hover:text-blue-600"
                      >
                        {exam.title}
                      </Link>
                      <span
                        className={`rounded px-2 py-0.5 text-xs font-medium ${
                          exam.isPublished
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {exam.isPublished ? "Đã xuất bản" : "Bản nháp"}
                      </span>
                      <span className="rounded bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700">
                        {exam.mode === "PDF_SHEET" ? "Phiếu PDF chia đôi" : "Tách câu"}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500">
                      {exam._count?.questions ?? 0} câu hỏi · {exam.durationMinutes} phút · Thang{" "}
                      {exam.totalPoints} điểm · {exam._count?.attempts ?? 0} lượt làm · Mã:{" "}
                      <span className="font-mono">{exam.slug}</span>
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <Link
                      href={`/teacher/exams/${exam.id}`}
                      className="inline-flex min-h-[42px] items-center rounded-xl border border-slate-300 px-4 py-2 font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Chỉnh sửa &amp; QR
                    </Link>
                    <Link
                      href={`/teacher/exams/${exam.id}/results`}
                      className="inline-flex min-h-[42px] items-center rounded-xl border border-blue-200 bg-blue-50 px-4 py-2 font-medium text-blue-700 hover:bg-blue-100"
                    >
                      Kết quả
                    </Link>
                    <button
                      type="button"
                      onClick={() => handleDelete(exam)}
                      className="inline-flex min-h-[42px] items-center rounded-xl border border-red-200 px-4 py-2 font-medium text-red-600 hover:bg-red-50"
                    >
                      Xóa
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
