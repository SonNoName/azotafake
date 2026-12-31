"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BookOpen,
  Clock,
  ExternalLink,
  Eye,
  FileText,
  History,
  Search,
  X,
} from "lucide-react";
import { AttemptResultView } from "@/components/exam/AttemptResultView";
import type { VisibleAttemptResult } from "@/lib/exam-visibility";

interface ExamAttemptHistoryItem {
  id: string;
  examId: string;
  examSlug: string;
  examTitle: string;
  examMode: string;
  attemptNumber: number;
  examCode: string;
  status: string;
  startedAt: string;
  submittedAt: string | null;
  canViewScore: boolean;
  canViewAnswers: boolean;
  totalScore: number | null;
  maxPoints: number;
  targetScale: number | null;
  scoreHiddenReason: string | null;
  className: string | null;
  classNames: string[];
}

interface HomeworkSubmissionHistoryItem {
  id: string;
  homeworkId: string;
  homeworkSlug: string;
  homeworkTitle: string;
  status: string;
  isLate: boolean;
  resubmitRequested: boolean;
  submittedAt: string;
  gradedAt: string | null;
  score: number | null;
  maxScore: number;
  teacherComment: string | null;
  fileCount: number;
  className: string | null;
  classNames: string[];
}

type HistoryFilter = "all" | "exams" | "homeworks";

function getExamStatusMeta(status: string): { label: string; className: string } {
  if (status === "GRADED") {
    return {
      label: "Đã chấm",
      className:
        "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300",
    };
  }
  if (status === "SUBMITTED") {
    return {
      label: "Đã nộp",
      className: "bg-blue-50 text-blue-700 dark:bg-blue-500/20 dark:text-blue-300",
    };
  }
  return {
    label: "Hết giờ",
    className: "bg-amber-50 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300",
  };
}

function getHomeworkStatusMeta(sub: HomeworkSubmissionHistoryItem): {
  label: string;
  className: string;
} {
  if (sub.resubmitRequested || sub.status === "RESUBMIT_REQUESTED") {
    return {
      label: "Yêu cầu nộp lại",
      className: "bg-red-50 text-red-700 dark:bg-red-500/20 dark:text-red-300",
    };
  }
  if (sub.status === "GRADED") {
    return {
      label: "Đã chấm",
      className:
        "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300",
    };
  }
  if (sub.status === "LATE" || sub.isLate) {
    return {
      label: "Nộp muộn",
      className: "bg-amber-50 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300",
    };
  }
  return {
    label: "Đã nộp",
    className: "bg-blue-50 text-blue-700 dark:bg-blue-500/20 dark:text-blue-300",
  };
}

export default function StudentHistoryPage() {
  const [examAttempts, setExamAttempts] = useState<ExamAttemptHistoryItem[]>([]);
  const [homeworkSubmissions, setHomeworkSubmissions] = useState<
    HomeworkSubmissionHistoryItem[]
  >([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<HistoryFilter>("all");
  const [search, setSearch] = useState("");

  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewLoading, setReviewLoading] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [reviewData, setReviewData] = useState<{
    examTitle: string;
    result: VisibleAttemptResult;
  } | null>(null);

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/student/history", { cache: "no-store" });
      const data = (await res.json()) as {
        examAttempts?: ExamAttemptHistoryItem[];
        homeworkSubmissions?: HomeworkSubmissionHistoryItem[];
        error?: string;
      };
      if (!mountedRef.current) return;
      if (!res.ok) {
        setError(data.error ?? "Không tải được lịch sử làm bài.");
        return;
      }
      setExamAttempts(data.examAttempts ?? []);
      setHomeworkSubmissions(data.homeworkSubmissions ?? []);
    } catch {
      if (mountedRef.current) setError("Lỗi kết nối máy chủ.");
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!reviewOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setReviewOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [reviewOpen]);

  const handleReviewAttempt = async (attemptId: string, fallbackTitle: string) => {
    setReviewOpen(true);
    setReviewLoading(true);
    setReviewError(null);
    setReviewData(null);
    try {
      const res = await fetch(`/api/attempts/${attemptId}`, { cache: "no-store" });
      const data = (await res.json()) as {
        exam?: { title?: string };
        result?: VisibleAttemptResult;
        error?: string;
      };
      if (!res.ok || !data.result) {
        setReviewError(data.error || "Không thể tải chi tiết bài làm.");
        return;
      }
      setReviewData({
        examTitle: data.exam?.title || fallbackTitle,
        result: data.result,
      });
    } catch {
      setReviewError("Lỗi kết nối khi tải chi tiết bài làm.");
    } finally {
      setReviewLoading(false);
    }
  };

  const normalizedQuery = search.trim().toLowerCase();

  const filteredExams = useMemo(() => {
    if (filter === "homeworks") return [];
    if (!normalizedQuery) return examAttempts;
    return examAttempts.filter((item) => {
      const cls = item.className ?? "Đề tự do / Link trực tiếp";
      return (
        item.examTitle.toLowerCase().includes(normalizedQuery) ||
        cls.toLowerCase().includes(normalizedQuery)
      );
    });
  }, [examAttempts, filter, normalizedQuery]);

  const filteredHomeworks = useMemo(() => {
    if (filter === "exams") return [];
    if (!normalizedQuery) return homeworkSubmissions;
    return homeworkSubmissions.filter((item) => {
      const cls = item.className ?? "Bài tập tự do / Link trực tiếp";
      return (
        item.homeworkTitle.toLowerCase().includes(normalizedQuery) ||
        cls.toLowerCase().includes(normalizedQuery)
      );
    });
  }, [homeworkSubmissions, filter, normalizedQuery]);

  const totalCount = examAttempts.length + homeworkSubmissions.length;

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900 dark:text-white">
            <History className="h-6 w-6 text-blue-600 dark:text-blue-400" />
            Lịch sử làm bài
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Xem lại tất cả bài thi (bao gồm đề theo lớp và link trực tiếp) và bài tập đã nộp.
          </p>
        </div>
        <Link
          href="/student"
          className="inline-flex min-h-11 items-center rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:bg-white/10 dark:text-slate-200 dark:hover:bg-white/15"
        >
          Về tổng quan
        </Link>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 dark:border-white/10 dark:bg-white/5">
        <div className="flex flex-wrap items-center gap-2">
          {[
            { key: "all" as const, label: `Tất cả (${totalCount})` },
            { key: "exams" as const, label: `Đề thi (${examAttempts.length})` },
            {
              key: "homeworks" as const,
              label: `Bài tập (${homeworkSubmissions.length})`,
            },
          ].map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setFilter(tab.key)}
              className={`inline-flex min-h-11 items-center justify-center rounded-xl px-4 py-2.5 text-sm font-semibold transition ${
                filter === tab.key
                  ? "bg-blue-600 text-white dark:bg-blue-500"
                  : "bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-white/10 dark:text-slate-200 dark:hover:bg-white/15"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm theo tên đề, bài tập, lớp..."
            className="min-h-11 w-full rounded-xl border border-slate-300 bg-white py-2.5 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-white/15 dark:bg-slate-900/80 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-blue-400"
          />
        </div>
      </div>

      {error && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/15 dark:text-red-300">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex min-h-11 items-center rounded-xl border border-red-300 bg-white px-4 py-2 text-xs font-semibold text-red-700 hover:bg-red-100 dark:border-red-400/30 dark:bg-white/10 dark:text-red-200 dark:hover:bg-white/15"
          >
            Thử lại
          </button>
        </div>
      )}

      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 dark:border-white/10 dark:bg-white/5 dark:text-slate-400">
          Đang tải lịch sử làm bài...
        </div>
      ) : (
        <div className="space-y-8">
          {filter !== "homeworks" && (
            <section className="space-y-3">
              <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-900 dark:text-white">
                <FileText className="h-5 w-5 text-blue-600 dark:text-blue-400" />
                Lịch sử bài thi ({filteredExams.length})
              </h2>

              {filteredExams.length === 0 ? (
                <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500 dark:border-white/10 dark:bg-white/5 dark:text-slate-400">
                  {normalizedQuery
                    ? "Không tìm thấy lượt thi nào khớp với từ khóa."
                    : "Bạn chưa hoàn thành bài thi nào."}
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredExams.map((att) => {
                    const meta = getExamStatusMeta(att.status);
                    const classLabel = att.className || "Đề tự do / Link trực tiếp";
                    const timeStr = att.submittedAt
                      ? new Date(att.submittedAt).toLocaleString("vi-VN")
                      : `Hết giờ (${new Date(att.startedAt).toLocaleString("vi-VN")})`;
                    const scaleDenominator =
                      att.targetScale && att.targetScale > 0
                        ? att.targetScale
                        : att.maxPoints;

                    return (
                      <article
                        key={att.id}
                        className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-white/5 dark:shadow-none"
                      >
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <Link
                              href={`/thi/${att.examSlug}`}
                              className="font-semibold text-slate-900 hover:text-blue-600 dark:text-slate-100 dark:hover:text-blue-400"
                            >
                              {att.examTitle}
                            </Link>
                            <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700 dark:bg-white/10 dark:text-slate-300">
                              Lần {att.attemptNumber}
                            </span>
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${meta.className}`}
                            >
                              {meta.label}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                            <span>Nguồn: {classLabel}</span>
                            <span className="inline-flex items-center gap-1">
                              <Clock className="h-3.5 w-3.5" />
                              {timeStr}
                            </span>
                          </div>

                          <p className="text-xs font-medium">
                            {att.canViewScore ? (
                              att.totalScore !== null ? (
                                <span className="text-emerald-700 dark:text-emerald-300">
                                  Điểm: {att.totalScore} / {scaleDenominator}
                                </span>
                              ) : (
                                <span className="text-slate-600 dark:text-slate-300">
                                  Đang chờ chấm điểm
                                </span>
                              )
                            ) : (
                              <span className="text-amber-700 dark:text-amber-300">
                                {att.scoreHiddenReason || "Điểm đang được ẩn"}
                              </span>
                            )}
                          </p>
                        </div>

                        <div className="flex shrink-0 flex-wrap items-center gap-2.5">
                          <Link
                            href={`/thi/${att.examSlug}`}
                            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:bg-white/10 dark:text-slate-200 dark:hover:bg-white/15"
                          >
                            <ExternalLink className="h-4 w-4" />
                            Vào đề thi
                          </Link>
                          <button
                            type="button"
                            onClick={() =>
                              void handleReviewAttempt(att.id, att.examTitle)
                            }
                            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-400"
                          >
                            <Eye className="h-4 w-4" />
                            Xem bài làm
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {filter !== "exams" && (
            <section className="space-y-3">
              <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-900 dark:text-white">
                <BookOpen className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
                Lịch sử nộp bài tập ({filteredHomeworks.length})
              </h2>

              {filteredHomeworks.length === 0 ? (
                <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500 dark:border-white/10 dark:bg-white/5 dark:text-slate-400">
                  {normalizedQuery
                    ? "Không tìm thấy bài nộp nào khớp với từ khóa."
                    : "Bạn chưa nộp bài tập nào."}
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredHomeworks.map((sub) => {
                    const meta = getHomeworkStatusMeta(sub);
                    const classLabel =
                      sub.className || "Bài tập tự do / Link trực tiếp";
                    return (
                      <article
                        key={sub.id}
                        className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-white/5 dark:shadow-none"
                      >
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <Link
                              href={`/bt/${sub.homeworkSlug}`}
                              className="font-semibold text-slate-900 hover:text-blue-600 dark:text-slate-100 dark:hover:text-blue-400"
                            >
                              {sub.homeworkTitle}
                            </Link>
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${meta.className}`}
                            >
                              {meta.label}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                            <span>Nguồn: {classLabel}</span>
                            <span className="inline-flex items-center gap-1">
                              <Clock className="h-3.5 w-3.5" />
                              Nộp lúc{" "}
                              {new Date(sub.submittedAt).toLocaleString("vi-VN")}
                            </span>
                            <span>{sub.fileCount} tệp đính kèm</span>
                          </div>

                          <p className="text-xs font-medium">
                            {sub.score !== null ? (
                              <span className="text-emerald-700 dark:text-emerald-300">
                                Điểm: {sub.score} / {sub.maxScore}
                              </span>
                            ) : (
                              <span className="text-slate-600 dark:text-slate-300">
                                Chưa chấm điểm
                              </span>
                            )}
                          </p>

                          {sub.teacherComment && (
                            <p className="rounded-lg border border-blue-100 bg-blue-50 px-3 py-1.5 text-xs text-blue-800 dark:border-blue-500/30 dark:bg-blue-500/15 dark:text-blue-200">
                              Nhận xét: {sub.teacherComment}
                            </p>
                          )}
                        </div>

                        <Link
                          href={`/bt/${sub.homeworkSlug}`}
                          className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:bg-white/10 dark:text-slate-200 dark:hover:bg-white/15"
                        >
                          <ExternalLink className="h-4 w-4" />
                          Xem bài tập
                        </Link>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          )}
        </div>
      )}

      {reviewOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm dark:bg-slate-950/75"
          onClick={() => setReviewOpen(false)}
        >
          <div
            className="max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-slate-200 bg-slate-50 p-4 shadow-2xl sm:p-6 dark:border-white/15 dark:bg-slate-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between gap-3 border-b border-slate-200 pb-3 dark:border-white/10">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Chi tiết bài làm{reviewData?.examTitle ? ` — ${reviewData.examTitle}` : ""}
              </h2>
              <button
                type="button"
                onClick={() => setReviewOpen(false)}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-100 dark:border-white/15 dark:bg-white/10 dark:text-slate-200 dark:hover:bg-white/15"
              >
                <X className="h-4 w-4" />
                Đóng
              </button>
            </div>

            {reviewLoading ? (
              <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 dark:border-white/10 dark:bg-white/5 dark:text-slate-400">
                Đang tải chi tiết bài làm...
              </div>
            ) : reviewError ? (
              <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/15 dark:text-red-300">
                {reviewError}
              </div>
            ) : reviewData ? (
              <AttemptResultView
                result={reviewData.result}
                examTitle={reviewData.examTitle}
              />
            ) : null}
          </div>
        </div>
      )}
    </main>
  );
}
