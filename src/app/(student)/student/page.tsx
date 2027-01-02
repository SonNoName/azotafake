"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AccountSettingsModal } from "@/components/ui/AccountSettingsModal";

interface JoinedClass {
  id: string;
  name: string;
  grade: string | null;
  academicYear: string | null;
  classCode: string;
  teacherName: string;
  rosterName: string;
}

interface StudentHomework {
  id: string;
  slug: string;
  title: string;
  deadline: string | null;
  maxScore: number;
  classNames: string[];
  statusLabel: string;
  submissionStatus: string | null;
  score: number | null;
  submittedAt: string | null;
}

interface StudentExam {
  id: string;
  slug: string;
  title: string;
  durationMinutes: number;
  totalPoints: number;
  openAt: string | null;
  closeAt: string | null;
  classNames: string[];
  statusLabel: string;
  attemptStatus: string | null;
  totalScore: number | null;
  submittedAt: string | null;
}

interface UrgentItem {
  key: string;
  kind: "exam" | "homework";
  title: string;
  classLabel: string;
  href: string;
  deadlineMs: number | null;
  urgency: "critical" | "warning";
  countdownText: string;
  ctaLabel: "Làm tiếp" | "Làm ngay";
}

interface ScoredProgressItem {
  key: string;
  kindLabel: "Thi" | "BT";
  title: string;
  scoreText: string;
  pct: number;
  sortDateMs: number;
}

const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;
const SEVENTY_TWO_HOURS_MS = 72 * 60 * 60 * 1000;

function parseTimeMs(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const ms = new Date(iso).getTime();
  return Number.isFinite(ms) ? ms : null;
}

function formatCountdown(targetMs: number, nowMs: number): string {
  const diffMs = Math.max(0, targetMs - nowMs);
  const totalMinutes = Math.max(1, Math.ceil(diffMs / 60_000));
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;
  if (days > 0) {
    return `Còn ${days} ngày ${hours} giờ`;
  }
  return `Còn ${hours} giờ ${minutes} phút`;
}

function isHomeworkPending(hw: StudentHomework, nowMs: number): boolean {
  if (hw.statusLabel !== "Chưa nộp" && hw.statusLabel !== "Yêu cầu nộp lại") {
    return false;
  }
  const deadlineMs = parseTimeMs(hw.deadline);
  return deadlineMs === null || deadlineMs > nowMs;
}

function isExamPending(ex: StudentExam, nowMs: number): boolean {
  if (ex.statusLabel !== "Chưa làm" && ex.statusLabel !== "Đang làm dở") {
    return false;
  }
  const openMs = parseTimeMs(ex.openAt);
  if (openMs !== null && openMs > nowMs) return false;
  const closeMs = parseTimeMs(ex.closeAt);
  return closeMs === null || closeMs > nowMs;
}

function homeworkBadgeClass(label: string) {
  if (label === "Đã chấm") {
    return "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300";
  }
  if (label === "Yêu cầu nộp lại") {
    return "bg-red-50 text-red-700 dark:bg-red-500/20 dark:text-red-300";
  }
  if (label === "Đã nộp" || label === "Nộp muộn") {
    return "bg-blue-50 text-blue-700 dark:bg-blue-500/20 dark:text-blue-300";
  }
  return "bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300";
}

function examBadgeClass(label: string) {
  if (label === "Đã chấm") {
    return "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300";
  }
  if (label === "Đang làm dở") {
    return "bg-amber-50 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300";
  }
  if (label === "Đã nộp") {
    return "bg-blue-50 text-blue-700 dark:bg-blue-500/20 dark:text-blue-300";
  }
  return "bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300";
}

export default function StudentDashboardPage() {
  const [classes, setClasses] = useState<JoinedClass[]>([]);
  const [homeworks, setHomeworks] = useState<StudentHomework[]>([]);
  const [exams, setExams] = useState<StudentExam[]>([]);
  const [accountFullName, setAccountFullName] = useState<string | null>(null);
  const [dismissNamePrompt, setDismissNamePrompt] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [dashRes, meRes] = await Promise.all([
        fetch("/api/student/dashboard", { cache: "no-store" }),
        fetch("/api/auth/me", { cache: "no-store" }),
      ]);
      const data = await dashRes.json().catch(() => ({}));
      const meData = await meRes.json().catch(() => ({}));
      if (meRes.ok && meData?.user?.fullName) {
        setAccountFullName(String(meData.user.fullName));
      }
      if (!dashRes.ok) {
        setError(data.error ?? "Không tải được bảng điều khiển.");
        return;
      }
      setClasses(data.classes ?? []);
      setHomeworks(data.homeworks ?? []);
      setExams(data.exams ?? []);
      setNowMs(Date.now());
    } catch {
      setError("Lỗi kết nối máy chủ.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const urgentItems = useMemo<UrgentItem[]>(() => {
    const items: UrgentItem[] = [];

    for (const ex of exams) {
      if (!isExamPending(ex, nowMs)) continue;
      const closeMs = parseTimeMs(ex.closeAt);
      const isInProgress = ex.statusLabel === "Đang làm dở";
      const within72h = closeMs !== null && closeMs - nowMs <= SEVENTY_TWO_HOURS_MS;
      if (!within72h && !isInProgress) continue;

      const urgency: "critical" | "warning" =
        closeMs !== null && closeMs - nowMs <= TWENTY_FOUR_HOURS_MS
          ? "critical"
          : "warning";

      const countdownText =
        closeMs !== null
          ? isInProgress
            ? `Đang làm dở · ${formatCountdown(closeMs, nowMs)}`
            : formatCountdown(closeMs, nowMs)
          : "Đang làm dở";

      items.push({
        key: `exam-${ex.id}`,
        kind: "exam",
        title: ex.title,
        classLabel: ex.classNames.join(", "),
        href: `/thi/${ex.slug}`,
        deadlineMs: closeMs,
        urgency,
        countdownText,
        ctaLabel: isInProgress ? "Làm tiếp" : "Làm ngay",
      });
    }

    for (const hw of homeworks) {
      if (!isHomeworkPending(hw, nowMs)) continue;
      const deadlineMs = parseTimeMs(hw.deadline);
      if (deadlineMs === null || deadlineMs - nowMs > SEVENTY_TWO_HOURS_MS) {
        continue;
      }

      const urgency: "critical" | "warning" =
        deadlineMs - nowMs <= TWENTY_FOUR_HOURS_MS ? "critical" : "warning";

      items.push({
        key: `hw-${hw.id}`,
        kind: "homework",
        title: hw.title,
        classLabel: hw.classNames.join(", "),
        href: `/bt/${hw.slug}`,
        deadlineMs,
        urgency,
        countdownText: formatCountdown(deadlineMs, nowMs),
        ctaLabel: "Làm ngay",
      });
    }

    return items.sort((a, b) => {
      const aTime = a.deadlineMs ?? Number.MAX_SAFE_INTEGER;
      const bTime = b.deadlineMs ?? Number.MAX_SAFE_INTEGER;
      if (aTime !== bTime) return aTime - bTime;
      if (a.ctaLabel !== b.ctaLabel) return a.ctaLabel === "Làm tiếp" ? -1 : 1;
      return a.title.localeCompare(b.title, "vi");
    });
  }, [exams, homeworks, nowMs]);

  const sortedHomeworks = useMemo(() => {
    return [...homeworks].sort((a, b) => {
      const aPending = isHomeworkPending(a, nowMs);
      const bPending = isHomeworkPending(b, nowMs);
      if (aPending !== bPending) return aPending ? -1 : 1;
      if (!aPending && !bPending) return 0;

      const aDeadline = parseTimeMs(a.deadline);
      const bDeadline = parseTimeMs(b.deadline);
      if (aDeadline !== null && bDeadline !== null) return aDeadline - bDeadline;
      if (aDeadline !== null) return -1;
      if (bDeadline !== null) return 1;
      return 0;
    });
  }, [homeworks, nowMs]);

  const sortedExams = useMemo(() => {
    return [...exams].sort((a, b) => {
      const aPending = isExamPending(a, nowMs);
      const bPending = isExamPending(b, nowMs);
      if (aPending !== bPending) return aPending ? -1 : 1;
      if (!aPending && !bPending) return 0;

      const aClose = parseTimeMs(a.closeAt);
      const bClose = parseTimeMs(b.closeAt);
      if (aClose !== null && bClose !== null && aClose !== bClose) {
        return aClose - bClose;
      }
      if (aClose !== null && bClose === null) return -1;
      if (aClose === null && bClose !== null) return 1;

      const aInProgress = a.statusLabel === "Đang làm dở";
      const bInProgress = b.statusLabel === "Đang làm dở";
      if (aInProgress !== bInProgress) return aInProgress ? -1 : 1;
      return 0;
    });
  }, [exams, nowMs]);

  const progressStats = useMemo(() => {
    const totalCount = homeworks.length + exams.length;
    const completedHomeworks = homeworks.filter(
      (hw) =>
        hw.statusLabel === "Đã chấm" ||
        hw.statusLabel === "Đã nộp" ||
        hw.statusLabel === "Nộp muộn"
    ).length;
    const completedExams = exams.filter(
      (ex) => ex.statusLabel === "Đã chấm" || ex.statusLabel === "Đã nộp"
    ).length;
    const completedCount = completedHomeworks + completedExams;
    const completionPct =
      totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

    const scoredItems: ScoredProgressItem[] = [];
    for (const hw of homeworks) {
      if (hw.score === null || hw.maxScore <= 0) continue;
      scoredItems.push({
        key: `hw-${hw.id}`,
        kindLabel: "BT",
        title: hw.title,
        scoreText: `${hw.score}/${hw.maxScore}`,
        pct: Math.max(0, Math.min(100, (hw.score / hw.maxScore) * 100)),
        sortDateMs: parseTimeMs(hw.submittedAt ?? hw.deadline) ?? 0,
      });
    }
    for (const ex of exams) {
      if (ex.totalScore === null || ex.totalPoints <= 0) continue;
      scoredItems.push({
        key: `ex-${ex.id}`,
        kindLabel: "Thi",
        title: ex.title,
        scoreText: `${ex.totalScore}/${ex.totalPoints}`,
        pct: Math.max(0, Math.min(100, (ex.totalScore / ex.totalPoints) * 100)),
        sortDateMs: parseTimeMs(ex.submittedAt ?? ex.closeAt) ?? 0,
      });
    }

    const avgScorePct =
      scoredItems.length > 0
        ? Math.round(
            scoredItems.reduce((sum, item) => sum + item.pct, 0) /
              scoredItems.length
          )
        : null;

    const recentScored = [...scoredItems]
      .sort((a, b) => a.sortDateMs - b.sortDateMs)
      .slice(-6);

    return {
      totalCount,
      completedCount,
      completionPct,
      avgScorePct,
      scoredCount: scoredItems.length,
      recentScored,
    };
  }, [exams, homeworks]);

  const hasPlaceholderName = Boolean(
    accountFullName && /^Học sinh\s+\d+/i.test(accountFullName.trim())
  );

  return (
    <main className="mx-auto max-w-6xl space-y-8 px-4 py-6">
      {hasPlaceholderName && !dismissNamePrompt && accountFullName && (
        <div className="glass-card flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-amber-300/80 bg-amber-50/75 p-4 dark:border-amber-400/30 dark:bg-amber-950/40">
          <div className="min-w-0 flex-1 space-y-1">
            <p className="text-sm font-bold text-amber-950 dark:text-amber-100">
              Hãy cập nhật Họ và tên thật của bạn
            </p>
            <p className="text-xs leading-relaxed text-amber-900 dark:text-amber-200">
              Tài khoản của bạn đang dùng tên mặc định (<strong>{accountFullName}</strong>). Vui lòng đổi sang{" "}
              <strong>Họ và tên</strong> thật trước khi làm bài thi để giáo viên chấm điểm chính xác.
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <AccountSettingsModal
              initialFullName={accountFullName}
              triggerLabel="Cập nhật Họ và tên"
              triggerClassName="inline-flex min-h-11 items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-blue-700 dark:bg-sky-600 dark:hover:bg-sky-500"
              onUpdated={(updated) => {
                setAccountFullName(updated.fullName);
                void load();
              }}
            />
            <button
              type="button"
              onClick={() => setDismissNamePrompt(true)}
              className="inline-flex min-h-11 items-center rounded-xl border border-amber-300 bg-white/80 px-3.5 py-2 text-sm font-medium text-amber-900 hover:bg-white dark:border-amber-400/30 dark:bg-slate-900/60 dark:text-amber-200 dark:hover:bg-slate-800"
            >
              Để sau
            </button>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Tổng quan Học sinh</h1>
          <p className="text-sm text-slate-500 dark:text-slate-300">
            Theo dõi lớp học, bài tập về nhà và các kỳ thi trực tuyến của bạn.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/student/history"
            className="inline-flex min-h-11 items-center rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:bg-slate-900/70 dark:text-slate-100 dark:hover:bg-slate-800"
          >
            Lịch sử làm bài
          </Link>
          <Link
            href="/student/classes/join"
            className="inline-flex min-h-11 items-center rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 dark:bg-sky-600 dark:hover:bg-sky-500"
          >
            + Tham gia lớp mới
          </Link>
        </div>
      </div>

      {error && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-950/45 dark:text-red-300">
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
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 dark:border-white/10 dark:bg-white/5 dark:text-slate-300">
          Đang tải dữ liệu học tập...
        </div>
      ) : (
        <>
          {urgentItems.length > 0 && (
            <section className="glass-card space-y-3 rounded-2xl border border-amber-300/75 bg-amber-50/70 p-4 backdrop-blur-md dark:border-amber-400/30 dark:bg-amber-950/35">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    Nhắc hạn sắp đóng
                  </h2>
                  <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-semibold text-rose-700 dark:bg-rose-500/20 dark:text-rose-200">
                    {urgentItems.length} việc cần xử lý
                  </span>
                </div>
                <span className="text-xs text-slate-600 dark:text-slate-300">
                  Ưu tiên các bài hạn trong 72 giờ tới hoặc đang làm dở
                </span>
              </div>

              <div className="grid gap-2.5 md:grid-cols-2">
                {urgentItems.map((item) => (
                  <article
                    key={item.key}
                    className="flex items-center justify-between gap-3 rounded-xl border border-white/70 bg-white/85 p-3.5 shadow-sm dark:border-white/10 dark:bg-slate-900/75 dark:shadow-none"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700 dark:bg-white/10 dark:text-slate-200">
                          {item.kind === "exam" ? "Đề thi" : "Bài tập"}
                        </span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            item.urgency === "critical"
                              ? "bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-200"
                              : "bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200"
                          }`}
                        >
                          {item.countdownText}
                        </span>
                      </div>
                      <Link
                        href={item.href}
                        className="block truncate text-sm font-semibold text-slate-900 hover:text-blue-600 dark:text-white dark:hover:text-sky-400"
                      >
                        {item.title}
                      </Link>
                      <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                        Lớp: {item.classLabel}
                        {item.deadlineMs !== null
                          ? ` · Hạn: ${new Date(item.deadlineMs).toLocaleString("vi-VN")}`
                          : ""}
                      </p>
                    </div>
                    <Link
                      href={item.href}
                      className={`inline-flex min-h-11 shrink-0 items-center rounded-xl px-4 py-2 text-sm font-semibold text-white transition ${
                        item.ctaLabel === "Làm tiếp"
                          ? "bg-amber-600 hover:bg-amber-700 dark:bg-amber-500 dark:hover:bg-amber-400"
                          : "bg-blue-600 hover:bg-blue-700 dark:bg-sky-600 dark:hover:bg-sky-500"
                      }`}
                    >
                      {item.ctaLabel}
                    </Link>
                  </article>
                ))}
              </div>
            </section>
          )}

          {progressStats.totalCount > 0 && (
            <section className="glass-card rounded-2xl border border-slate-200/90 bg-white/85 p-4 backdrop-blur-md dark:border-white/12 dark:bg-slate-900/65">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-3">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                      Tiến độ học tập
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Hoàn thành {progressStats.completedCount}/{progressStats.totalCount} đề &amp; bài tập ({progressStats.completionPct}%)
                    </p>
                  </div>
                  <div className="h-2.5 w-32 overflow-hidden rounded-full bg-slate-200 dark:bg-white/10">
                    <div
                      className="h-full rounded-full bg-emerald-500 transition-all dark:bg-emerald-400"
                      style={{ width: `${progressStats.completionPct}%` }}
                    />
                  </div>
                  <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700 dark:bg-blue-500/20 dark:text-blue-200">
                    Điểm TB:{" "}
                    {progressStats.avgScorePct !== null
                      ? `${progressStats.avgScorePct}% (${progressStats.scoredCount} bài)`
                      : "Chưa có điểm"}
                  </span>
                </div>

                {progressStats.recentScored.length > 0 && (
                  <div className="flex items-end gap-2">
                    <span className="mr-1 self-center text-xs font-medium text-slate-500 dark:text-slate-400">
                      {progressStats.recentScored.length} bài chấm gần nhất:
                    </span>
                    <div className="flex items-end gap-1.5">
                      {progressStats.recentScored.map((item) => {
                        const roundedPct = Math.round(item.pct);
                        const barColor =
                          roundedPct >= 80
                            ? "bg-emerald-500 dark:bg-emerald-400"
                            : roundedPct >= 50
                              ? "bg-blue-500 dark:bg-sky-400"
                              : "bg-amber-500 dark:bg-amber-400";
                        return (
                          <div
                            key={item.key}
                            title={`${item.title}: ${item.scoreText} (${roundedPct}%)`}
                            className="flex flex-col items-center gap-1"
                          >
                            <div className="flex h-10 w-6 items-end overflow-hidden rounded-md bg-slate-100 p-0.5 dark:bg-white/10">
                              <div
                                className={`w-full rounded-sm ${barColor}`}
                                style={{ height: `${Math.max(12, roundedPct)}%` }}
                              />
                            </div>
                            <span className="text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                              {item.scoreText}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </section>
          )}

          <section className="space-y-3">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
              Lớp học đã tham gia ({classes.length})
            </h2>
            {classes.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-sm text-slate-600 dark:border-white/15 dark:bg-white/5 dark:text-slate-300">
                Bạn chưa tham gia lớp học nào.{" "}
                <Link
                  href="/student/classes/join"
                  className="font-medium text-blue-600 hover:underline dark:text-sky-400"
                >
                  Nhập mã lớp để xác nhận tên của bạn ngay
                </Link>
                .
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {classes.map((c) => (
                  <div
                    key={c.id}
                    className="rounded-xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-white/5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-semibold text-slate-900 dark:text-white">{c.name}</h3>
                      <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-600 dark:bg-white/10 dark:text-slate-200">
                        {c.classCode}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      Giáo viên: {c.teacherName}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                      Học sinh trong danh sách: <strong>{c.rosterName}</strong>
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="grid gap-6 lg:grid-cols-2">
            <div className="space-y-3">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                Bài tập được giao ({sortedHomeworks.length})
              </h2>
              {sortedHomeworks.length === 0 ? (
                <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500 dark:border-white/10 dark:bg-white/5 dark:text-slate-400">
                  Chưa có bài tập nào được giao.
                </div>
              ) : (
                <div className="space-y-3">
                  {sortedHomeworks.map((hw) => (
                    <article
                      key={hw.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-white/5"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            href={`/bt/${hw.slug}`}
                            className="font-semibold text-slate-900 hover:text-blue-600 dark:text-slate-100 dark:hover:text-sky-400"
                          >
                            {hw.title}
                          </Link>
                          <span
                            className={`rounded px-2 py-0.5 text-xs font-medium ${homeworkBadgeClass(
                              hw.statusLabel
                            )}`}
                          >
                            {hw.statusLabel}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Lớp: {hw.classNames.join(", ")}
                          {hw.deadline
                            ? ` · Hạn: ${new Date(hw.deadline).toLocaleString("vi-VN")}`
                            : ""}
                          {hw.score !== null ? ` · Điểm: ${hw.score}/${hw.maxScore}` : ""}
                        </p>
                      </div>
                      <Link
                        href={`/bt/${hw.slug}`}
                        className="inline-flex min-h-11 shrink-0 items-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:bg-white/10 dark:text-slate-200 dark:hover:bg-white/15"
                      >
                        {hw.statusLabel === "Chưa nộp" || hw.statusLabel === "Yêu cầu nộp lại"
                          ? "Làm bài"
                          : "Xem bài"}
                      </Link>
                    </article>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-3">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                Đề thi được giao ({sortedExams.length})
              </h2>
              {sortedExams.length === 0 ? (
                <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500 dark:border-white/10 dark:bg-white/5 dark:text-slate-400">
                  Chưa có đề thi nào đang mở.
                </div>
              ) : (
                <div className="space-y-3">
                  {sortedExams.map((ex) => (
                    <article
                      key={ex.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-white/5"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            href={`/thi/${ex.slug}`}
                            className="font-semibold text-slate-900 hover:text-blue-600 dark:text-slate-100 dark:hover:text-sky-400"
                          >
                            {ex.title}
                          </Link>
                          <span
                            className={`rounded px-2 py-0.5 text-xs font-medium ${examBadgeClass(
                              ex.statusLabel
                            )}`}
                          >
                            {ex.statusLabel}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Lớp: {ex.classNames.join(", ")} · {ex.durationMinutes} phút
                          {ex.closeAt
                            ? ` · Đóng: ${new Date(ex.closeAt).toLocaleString("vi-VN")}`
                            : ""}
                          {ex.totalScore !== null
                            ? ` · Điểm: ${ex.totalScore}/${ex.totalPoints}`
                            : ""}
                        </p>
                      </div>
                      <Link
                        href={`/thi/${ex.slug}`}
                        className="inline-flex min-h-11 shrink-0 items-center rounded-xl bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 dark:bg-sky-600 dark:hover:bg-sky-500"
                      >
                        {ex.statusLabel === "Đang làm dở"
                          ? "Làm tiếp"
                          : ex.statusLabel === "Chưa làm"
                            ? "Vào thi"
                            : "Chi tiết"}
                      </Link>
                    </article>
                  ))}
                </div>
              )}
            </div>
          </section>
        </>
      )}
    </main>
  );
}
