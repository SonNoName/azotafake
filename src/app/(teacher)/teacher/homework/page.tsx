"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import FolderTree from "@/components/ui/FolderTree";

interface HomeworkSummaryItem {
  id: string;
  slug: string;
  title: string;
  deadline: string | null;
  allowLateSubmission: boolean;
  requireLogin: boolean;
  maxScore: number;
  createdAt: string;
  folder: { id: string; name: string } | null;
  classes: Array<{
    classroom: {
      id: string;
      name: string;
      classCode: string;
      _count: { rosterEntries: number };
    };
  }>;
  _count: { submissions: number };
}

export default function TeacherHomeworkListPage() {
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [homeworks, setHomeworks] = useState<HomeworkSummaryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const qs = selectedFolderId
        ? `?folderId=${encodeURIComponent(selectedFolderId)}`
        : "";
      const res = await fetch(`/api/homeworks${qs}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Không tải được danh sách bài tập.");
        setHomeworks([]);
        return;
      }
      setHomeworks(json.homeworks ?? []);
    } catch {
      setError("Không thể kết nối máy chủ.");
    } finally {
      setLoading(false);
    }
  }, [selectedFolderId]);

  useEffect(() => {
    load();
  }, [load]);

  async function copyShareLink(hw: HomeworkSummaryItem) {
    const url = `${window.location.origin}/bt/${hw.slug}`;
    await navigator.clipboard?.writeText(url);
    setCopiedId(hw.id);
    setTimeout(() => setCopiedId((cur) => (cur === hw.id ? null : cur)), 2000);
  }

  async function deleteHomework(hw: HomeworkSummaryItem) {
    if (!window.confirm(`Xóa bài tập "${hw.title}"?`)) return;
    const res = await fetch(`/api/homeworks/${hw.id}`, { method: "DELETE" });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      setError(d.error || "Không thể xóa bài tập.");
      return;
    }
    load();
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-6">
            <Link href="/teacher" className="text-lg font-bold text-blue-600">
              Azuta
            </Link>
            <nav className="flex gap-4 text-sm font-medium text-slate-600">
              <Link href="/teacher/classes" className="hover:text-slate-900">
                Lớp học
              </Link>
              <Link href="/teacher/homework" className="text-blue-600">
                Bài tập
              </Link>
              <Link href="/teacher/exams" className="hover:text-slate-900">
                Đề thi
              </Link>
            </nav>
          </div>
          <Link
            href="/teacher/homework/new"
            className="inline-flex min-h-[42px] items-center rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
          >
            + Tạo bài tập
          </Link>
        </div>
      </header>

      <main className="mx-auto grid max-w-7xl gap-6 px-4 py-6 lg:grid-cols-[260px_1fr]">
        <aside className="rounded-xl border border-slate-200 bg-white p-4 self-start">
          <FolderTree
            type="HOMEWORK"
            selectedFolderId={selectedFolderId}
            onSelectFolder={setSelectedFolderId}
          />
        </aside>

        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h1 className="text-xl font-bold text-slate-900">Danh sách Bài tập</h1>
            <span className="text-sm text-slate-500">
              {homeworks.length} bài tập
            </span>
          </div>

          {error && (
            <div className="rounded-lg bg-red-50 px-4 py-2 text-sm text-red-700">
              {error}
            </div>
          )}

          {loading ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
              Đang tải danh sách bài tập...
            </div>
          ) : homeworks.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
              Chưa có bài tập nào trong thư mục này.
            </div>
          ) : (
            <div className="space-y-3">
              {homeworks.map((hw) => (
                <article
                  key={hw.id}
                  className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-xs"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/teacher/homework/${hw.id}`}
                        className="text-base font-semibold text-slate-900 hover:text-blue-600"
                      >
                        {hw.title}
                      </Link>
                      {hw.folder && (
                        <span className="rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
                          {hw.folder.name}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500">
                      Lớp:{" "}
                      {hw.classes.length > 0
                        ? hw.classes.map((c) => c.classroom.name).join(", ")
                        : "Chưa gán lớp"}
                      {" · "}Đã nộp: <b>{hw._count.submissions}</b>
                      {" · "}Thang điểm: {hw.maxScore}
                      {hw.deadline
                        ? ` · Hạn: ${new Date(hw.deadline).toLocaleString("vi-VN")}`
                        : " · Không giới hạn hạn nộp"}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-sm font-medium">
                    <button
                      type="button"
                      onClick={() => copyShareLink(hw)}
                      className="inline-flex min-h-[42px] items-center rounded-xl border border-slate-300 px-3.5 py-2 text-slate-700 hover:bg-slate-50"
                    >
                      {copiedId === hw.id ? "Đã sao chép link" : "Sao chép link"}
                    </button>
                    <Link
                      href={`/bt/${hw.slug}`}
                      target="_blank"
                      className="inline-flex min-h-[42px] items-center rounded-xl border border-slate-300 px-3.5 py-2 text-slate-700 hover:bg-slate-50"
                    >
                      Trang nộp bài
                    </Link>
                    <Link
                      href={`/teacher/homework/${hw.id}`}
                      className="inline-flex min-h-[42px] items-center rounded-xl bg-blue-600 px-3.5 py-2 text-white hover:bg-blue-700"
                    >
                      DS nộp bài & Chấm bài
                    </Link>
                    <button
                      type="button"
                      onClick={() => deleteHomework(hw)}
                      className="inline-flex min-h-[42px] items-center rounded-xl border border-red-200 px-3.5 py-2 text-red-600 hover:bg-red-50"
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
