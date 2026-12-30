"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  BookOpen,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  FileText,
  GraduationCap,
  HelpCircle,
  History,
  Home,
  Lock,
  RotateCcw,
  ShieldCheck,
  User,
  UserCheck,
  X,
} from "lucide-react";
import ExamRunner, { type RunnerStartPayload } from "@/components/exam/ExamRunner";
import { AttemptResultView } from "@/components/exam/AttemptResultView";
import { ExamLeaderboard } from "@/components/exam/ExamLeaderboard";
import type { VisibleAttemptResult } from "@/lib/exam-visibility";

interface RosterEntryItem {
  id: string;
  classId: string;
  orderIndex: number;
  fullName: string;
  studentId: string | null;
}

interface ClassroomItem {
  id: string;
  name: string;
  rosterEntries: RosterEntryItem[];
}

interface ExamLobbyInfo {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  mode: string;
  teacherName: string;
  durationMinutes: number;
  maxAttempts: number;
  openAt: string | null;
  closeAt: string | null;
  requireLogin: boolean;
  passwordRequired: boolean;
  enableSupervision: boolean;
  blockCopyPaste: boolean;
  requireWebcam: boolean;
  totalPoints: number;
  status: "OPEN" | "NOT_OPEN" | "CLOSED";
}

interface FinishedAttemptItem {
  id: string;
  attemptNumber: number;
  status: string;
  startedAt: string;
  submittedAt: string | null;
  canViewScore: boolean;
  totalScore: number | null;
  maxPoints: number;
  scoreHiddenReason: string | null;
}

interface LobbyResponse {
  exam: ExamLobbyInfo;
  serverNow?: string;
  requiresAuth: boolean;
  currentUser?: { userId: string; role: string } | null;
  classes: ClassroomItem[];
  activeAttempt: { id: string; expiresAt: string } | null;
  attemptsUsed: number;
  finishedAttempts?: FinishedAttemptItem[];
}

function formatWaitCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  if (days > 0) return `${days} ngày ${pad(hours)}:${pad(mins)}:${pad(secs)}`;
  return `${pad(hours)}:${pad(mins)}:${pad(secs)}`;
}

function getAttemptStatusMeta(status: string): { label: string; className: string } {
  if (status === "GRADED") {
    return { label: "Đã chấm", className: "bg-emerald-50 text-emerald-700" };
  }
  if (status === "SUBMITTED") {
    return { label: "Đã nộp", className: "bg-blue-50 text-blue-700" };
  }
  return { label: "Hết giờ", className: "bg-amber-50 text-amber-800" };
}

function formatOpenWindow(openAt: string | null, closeAt: string | null): string {
  if (!openAt && !closeAt) return "Tự do";
  const fmt = (iso: string) =>
    new Date(iso).toLocaleString("vi-VN", {
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  if (openAt && closeAt) return `${fmt(openAt)} – ${fmt(closeAt)}`;
  if (openAt) return `Từ ${fmt(openAt)}`;
  return `Đến ${fmt(closeAt!)}`;
}

export default function StudentExamPage() {
  const params = useParams<{ slug: string }>();
  const slug = params?.slug;

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [lobby, setLobby] = useState<LobbyResponse | null>(null);
  const [serverOffsetMs, setServerOffsetMs] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const [selectedClassId, setSelectedClassId] = useState<string>("");
  const [rosterEntryId, setRosterEntryId] = useState<string>("");
  const [guestName, setGuestName] = useState("");
  const [password, setPassword] = useState("");
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  const [runnerData, setRunnerData] = useState<RunnerStartPayload | null>(null);
  const lobbyRef = useRef<LobbyResponse | null>(null);
  const lastFetchAtRef = useRef(0);
  const firedBoundaryRef = useRef<string | null>(null);

  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewLoading, setReviewLoading] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [reviewData, setReviewData] = useState<{
    examTitle: string;
    result: VisibleAttemptResult;
  } | null>(null);

  const loadLobby = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!slug) return;
      const silent = Boolean(opts?.silent && lobbyRef.current);
      if (!silent) {
        setLoading(true);
        setError(null);
      }
      setRefreshError(null);
      lastFetchAtRef.current = Date.now();
      try {
        const res = await fetch(`/api/thi/${slug}`, { cache: "no-store" });
        const dateHeader = res.headers.get("date");
        const data = (await res.json()) as LobbyResponse & { error?: string };
        const parsedServerMs = data.serverNow
          ? Date.parse(data.serverNow)
          : dateHeader
            ? Date.parse(dateHeader)
            : Number.NaN;
        if (Number.isFinite(parsedServerMs)) {
          setServerOffsetMs(parsedServerMs - Date.now());
          setNowMs(Date.now());
        }
        if (!res.ok) {
          const msg = data.error || "Không thể tải thông tin đề thi.";
          if (silent) setRefreshError(msg);
          else setError(msg);
          return;
        }
        lobbyRef.current = data;
        setLobby(data);
        if (data.classes?.length > 0) {
          setSelectedClassId((prevClassId) => {
            const validPrev = data.classes.some((c) => c.id === prevClassId);
            if (validPrev) return prevClassId;
            if (data.currentUser) {
              const boundClass = data.classes.find((cls) =>
                cls.rosterEntries.some((r) => r.studentId === data.currentUser?.userId)
              );
              if (boundClass) return boundClass.id;
            }
            return data.classes[0].id;
          });
          setRosterEntryId((prevRosterId) => {
            const stillValid = data.classes.some((cls) =>
              cls.rosterEntries.some((r) => r.id === prevRosterId)
            );
            if (stillValid) return prevRosterId;
            if (data.currentUser) {
              for (const cls of data.classes) {
                const bound = cls.rosterEntries.find(
                  (r) => r.studentId === data.currentUser?.userId
                );
                if (bound) return bound.id;
              }
            }
            return "";
          });
        } else {
          setSelectedClassId("");
          setRosterEntryId("");
        }
      } catch {
        const msg = "Lỗi kết nối khi tải đề thi.";
        if (silent) setRefreshError(msg);
        else setError(msg);
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [slug]
  );

  useEffect(() => {
    void loadLobby();
  }, [loadLobby]);

  useEffect(() => {
    if (!lobby || runnerData) return;
    const hasSchedule = Boolean(lobby.exam.openAt || lobby.exam.closeAt);
    if (!hasSchedule) return;
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [lobby, runnerData]);

  useEffect(() => {
    if (!lobby || runnerData) return;
    const effectiveNow = nowMs + serverOffsetMs;
    const targetIso =
      lobby.exam.status === "NOT_OPEN"
        ? lobby.exam.openAt
        : lobby.exam.status === "OPEN"
          ? lobby.exam.closeAt
          : null;
    if (!targetIso) return;
    const targetMs = Date.parse(targetIso);
    if (!Number.isFinite(targetMs)) return;

    const boundaryKey = `${lobby.exam.status}:${targetIso}`;
    const remainingMs = targetMs - effectiveNow;
    if (remainingMs <= 0) {
      if (firedBoundaryRef.current !== boundaryKey) {
        firedBoundaryRef.current = boundaryKey;
        void loadLobby({ silent: true });
      }
      return;
    }

    const delayMs = Math.min(remainingMs + 250, 2_147_483_000);
    const t = window.setTimeout(() => {
      firedBoundaryRef.current = boundaryKey;
      void loadLobby({ silent: true });
    }, delayMs);
    return () => window.clearTimeout(t);
  }, [lobby, runnerData, nowMs, serverOffsetMs, loadLobby]);

  useEffect(() => {
    if (runnerData) return;
    const refreshIfStale = () => {
      if (Date.now() - lastFetchAtRef.current < 1500) return;
      void loadLobby({ silent: true });
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") refreshIfStale();
    };
    const onOnline = () => {
      refreshIfStale();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("online", onOnline);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("online", onOnline);
    };
  }, [runnerData, loadLobby]);

  useEffect(() => {
    if (!reviewOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setReviewOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [reviewOpen]);

  const handleReviewAttempt = async (attemptId: string) => {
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
        examTitle: data.exam?.title || lobby?.exam.title || "",
        result: data.result,
      });
    } catch {
      setReviewError("Lỗi kết nối khi tải chi tiết bài làm.");
    } finally {
      setReviewLoading(false);
    }
  };

  const handleStart = async () => {
    if (!slug || starting) return;
    if (lobby?.exam.enableSupervision && typeof document !== "undefined") {
      document.documentElement?.requestFullscreen?.().catch(() => {});
    }
    setStarting(true);
    setStartError(null);
    try {
      const res = await fetch(`/api/thi/${slug}/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          password: password || undefined,
          rosterEntryId: rosterEntryId || undefined,
          guestName: guestName.trim() || undefined,
        }),
      });
      const data = (await res.json()) as RunnerStartPayload & { error?: string };
      if (!res.ok) {
        setStartError(data.error || "Không thể bắt đầu làm bài.");
        return;
      }
      setRunnerData(data);
    } catch {
      setStartError("Mất kết nối mạng. Vui lòng thử lại.");
    } finally {
      setStarting(false);
    }
  };

  if (runnerData) {
    return (
      <main className="mx-auto min-h-screen max-w-7xl px-4 py-4 sm:px-6">
        <ExamRunner
          initialData={runnerData}
          examSlug={lobby?.exam.slug ?? slug}
          onExitToLobby={() => {
            setRunnerData(null);
            void loadLobby();
          }}
        />
      </main>
    );
  }

  if (loading) {
    return (
      <main className="bg-azota-ambient flex min-h-[calc(100vh-2.5rem)] items-center justify-center px-4">
        <div className="glass-card rounded-2xl border px-6 py-4 text-sm font-medium text-slate-700 dark:text-slate-200">
          Đang tải thông tin bài thi...
        </div>
      </main>
    );
  }

  if (error || !lobby) {
    return (
      <main className="bg-azota-ambient flex min-h-[calc(100vh-2.5rem)] flex-col items-center justify-center gap-3 px-4">
        <div className="w-full max-w-lg rounded-2xl border border-red-200/80 bg-white/85 p-6 text-center shadow-sm backdrop-blur-md dark:border-red-500/30 dark:bg-slate-900/75">
          <h1 className="text-lg font-bold text-red-700 dark:text-red-300">
            {error || "Không tìm thấy bài thi."}
          </h1>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => void loadLobby()}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
            >
              <RotateCcw className="h-4 w-4" />
              Kiểm tra lại
            </button>
            <Link
              href="/"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 bg-white/80 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-white dark:border-white/15 dark:bg-white/10 dark:text-slate-100 dark:hover:bg-white/15"
            >
              <Home className="h-4 w-4" />
              Về trang chủ
            </Link>
          </div>
        </div>
      </main>
    );
  }

  const { exam } = lobby;
  const activeClass = lobby.classes.find((c) => c.id === selectedClassId);
  const canStartNew =
    exam.status === "OPEN" &&
    (exam.maxAttempts === 0 || lobby.attemptsUsed < exam.maxAttempts);

  const boundRoster = lobby.currentUser
    ? lobby.classes
        .flatMap((c) => c.rosterEntries)
        .find((r) => r.studentId === lobby.currentUser?.userId) ?? null
    : null;

  const dashboardHref =
    lobby.currentUser?.role === "TEACHER" ? "/teacher" : "/student";
  const displayName =
    boundRoster?.fullName ||
    (lobby.currentUser?.role === "TEACHER" ? "Giáo viên" : "Học sinh");
  const displayInitial = displayName.trim().charAt(0).toUpperCase() || "A";
  const roleLabel =
    lobby.currentUser?.role === "TEACHER" ? "Giáo viên" : "Học sinh";

  return (
    <div className="bg-azota-ambient flex min-h-[calc(100vh-2.5rem)] gap-3 md:p-3">
      {/* Slim Liquid Glass Azota-style left icon rail */}
      <aside className="hidden w-16 shrink-0 flex-col items-center gap-3 rounded-2xl border border-blue-400/40 bg-blue-600/85 py-4 text-white shadow-lg shadow-blue-900/15 ring-1 ring-inset ring-white/25 backdrop-blur-md md:flex dark:border-white/12 dark:bg-slate-900/65 dark:shadow-black/40 dark:ring-white/10">
        <Link
          href="/"
          title="Azuta — Trang chủ"
          className="mb-2 flex h-10 w-10 items-center justify-center rounded-xl bg-white/18 text-white ring-1 ring-inset ring-white/25 transition hover:bg-white/28 dark:bg-blue-500/20 dark:ring-white/15"
        >
          <GraduationCap className="h-5 w-5" />
        </Link>

        <Link
          href="/"
          title="Trang chủ"
          aria-label="Trang chủ"
          className="flex h-11 w-11 items-center justify-center rounded-xl text-blue-50/90 transition hover:bg-white/15 hover:text-white dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white"
        >
          <Home className="h-5 w-5" />
        </Link>

        <Link
          href={`/thi/${exam.slug}`}
          title="Đề thi hiện tại"
          aria-label="Đề thi hiện tại"
          className="flex h-11 w-11 items-center justify-center rounded-xl bg-white text-blue-700 shadow-sm dark:bg-sky-500/25 dark:text-sky-300 dark:ring-1 dark:ring-sky-400/40"
        >
          <FileText className="h-5 w-5" />
        </Link>

        <Link
          href={lobby.currentUser ? dashboardHref : "/student"}
          title="Bảng điều khiển"
          aria-label="Bảng điều khiển"
          className="flex h-11 w-11 items-center justify-center rounded-xl text-blue-50/90 transition hover:bg-white/15 hover:text-white dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white"
        >
          <BookOpen className="h-5 w-5" />
        </Link>

        <Link
          href="/huong-dan"
          title="Hướng dẫn"
          aria-label="Hướng dẫn"
          className="flex h-11 w-11 items-center justify-center rounded-xl text-blue-50/90 transition hover:bg-white/15 hover:text-white dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white"
        >
          <HelpCircle className="h-5 w-5" />
        </Link>
      </aside>

      {/* Rounded Liquid Glass inner canvas */}
      <div className="flex min-w-0 flex-1 flex-col bg-white/50 ring-1 ring-inset ring-white/50 backdrop-blur-md md:rounded-2xl md:border md:border-white/70 md:shadow-sm dark:bg-slate-900/45 dark:ring-white/8 dark:md:border-white/12">
        {/* Top bar inside canvas */}
        <header className="flex items-center justify-between gap-3 border-b border-white/60 bg-white/65 px-4 py-3 backdrop-blur-md sm:px-6 md:rounded-t-2xl dark:border-white/10 dark:bg-slate-900/60">
          <div className="flex items-center gap-2">
            <Link
              href={lobby.currentUser ? dashboardHref : "/"}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-medium text-slate-700 transition hover:bg-white/80 hover:text-slate-950 dark:text-slate-200 dark:hover:bg-white/10 dark:hover:text-white"
            >
              <ChevronLeft className="h-4 w-4" />
              <span>Quay lại</span>
            </Link>
            <div className="flex items-center gap-1.5 md:hidden">
              <Link
                href="/"
                className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-600 hover:bg-white/75 dark:text-slate-300 dark:hover:bg-white/10"
                aria-label="Trang chủ"
              >
                <Home className="h-4 w-4" />
              </Link>
              <Link
                href="/huong-dan"
                className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-600 hover:bg-white/75 dark:text-slate-300 dark:hover:bg-white/10"
                aria-label="Hướng dẫn"
              >
                <HelpCircle className="h-4 w-4" />
              </Link>
            </div>
          </div>

          {lobby.currentUser ? (
            <Link
              href={dashboardHref}
              className="flex min-h-[42px] items-center gap-2.5 rounded-xl px-3 py-1.5 transition hover:bg-white/75 dark:hover:bg-white/10"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-blue-600 text-xs font-bold text-white shadow-xs">
                {displayInitial}
              </span>
              <div className="hidden text-left leading-tight sm:block">
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-50">
                  {displayName}
                </div>
                <div className="text-[11px] text-slate-600 dark:text-slate-300">{roleLabel}</div>
              </div>
            </Link>
          ) : (
            <Link
              href={`/login?next=${encodeURIComponent(`/thi/${exam.slug}`)}`}
              className="inline-flex min-h-[42px] items-center rounded-xl border border-white/75 bg-white/75 px-4 py-2 text-sm font-semibold text-slate-800 transition hover:bg-white dark:border-white/15 dark:bg-white/10 dark:text-slate-100 dark:hover:bg-white/15"
            >
              Đăng nhập
            </Link>
          )}
        </header>

        <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col items-center px-4 py-8 sm:py-10">
          {/* Centered crisp Liquid Glass exam card */}
          <div className="w-full rounded-2xl border border-white/75 bg-white/80 p-6 shadow-md ring-1 ring-inset ring-white/60 backdrop-blur-md sm:p-8 dark:border-white/12 dark:bg-slate-900/70 dark:shadow-black/35 dark:ring-white/10">
            {refreshError && (
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-400/25 dark:bg-amber-950/40 dark:text-amber-200">
                <span>{refreshError}</span>
                <button
                  type="button"
                  onClick={() => void loadLobby({ silent: true })}
                  className="font-semibold underline"
                >
                  Kiểm tra lại
                </button>
              </div>
            )}
            <div className="text-center">
              <div className="mb-2 flex flex-wrap items-center justify-center gap-2">
                <span
                  className={`rounded-full px-3 py-0.5 text-xs font-semibold ${
                    exam.status === "OPEN"
                      ? "bg-emerald-500/15 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300"
                      : "bg-amber-500/15 text-amber-800 dark:bg-amber-400/15 dark:text-amber-300"
                  }`}
                >
                  {exam.status === "OPEN"
                    ? "Đang mở"
                    : exam.status === "NOT_OPEN"
                      ? "Chưa mở"
                      : "Đã đóng"}
                </span>
              </div>

              <h1 className="text-xl font-extrabold uppercase tracking-tight text-slate-900 sm:text-2xl dark:text-white">
                {exam.title}
              </h1>
              <p className="mt-1 text-xs font-medium text-slate-600 dark:text-slate-300">
                Mã đề thi: <span className="font-mono text-slate-800 dark:text-slate-100">{exam.slug}</span>
              </p>
              {exam.description && (
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{exam.description}</p>
              )}
            </div>

            {/* Clean metadata rows */}
            <div className="mt-6 divide-y divide-slate-200/70 rounded-xl border border-white/70 bg-slate-50/75 px-4 text-sm dark:divide-white/10 dark:border-white/10 dark:bg-slate-950/55">
              <div className="flex items-center justify-between gap-3 py-2.5">
                <span className="inline-flex items-center gap-2 text-slate-600 dark:text-slate-300">
                  <Clock className="h-4 w-4 text-blue-600 dark:text-sky-400" />
                  Thời gian làm bài
                </span>
                <span className="font-semibold text-slate-900 dark:text-slate-50">
                  {exam.durationMinutes} phút
                </span>
              </div>
              <div className="flex items-center justify-between gap-3 py-2.5">
                <span className="inline-flex items-center gap-2 text-slate-600 dark:text-slate-300">
                  <Calendar className="h-4 w-4 text-blue-600 dark:text-sky-400" />
                  Thời gian vào thi
                </span>
                <span className="text-right font-semibold text-slate-900 dark:text-slate-50">
                  {formatOpenWindow(exam.openAt, exam.closeAt)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3 py-2.5">
                <span className="inline-flex items-center gap-2 text-slate-600 dark:text-slate-300">
                  <FileText className="h-4 w-4 text-blue-600 dark:text-sky-400" />
                  Loại đề
                </span>
                <span className="font-semibold text-slate-900 dark:text-slate-50">
                  {exam.mode === "PDF_SHEET"
                    ? "Phiếu PDF chia đôi"
                    : "Đề thi trực tuyến"}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3 py-2.5">
                <span className="inline-flex items-center gap-2 text-slate-600 dark:text-slate-300">
                  <User className="h-4 w-4 text-blue-600 dark:text-sky-400" />
                  Giáo viên
                </span>
                <span className="font-semibold text-slate-900 dark:text-slate-50">
                  {exam.teacherName}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3 py-2.5">
                <span className="inline-flex items-center gap-2 text-slate-600 dark:text-slate-300">
                  <RotateCcw className="h-4 w-4 text-blue-600 dark:text-sky-400" />
                  Lượt làm bài của bạn
                </span>
                <span className="font-semibold text-slate-900 dark:text-slate-50">
                  {exam.maxAttempts === 0
                    ? `${lobby.attemptsUsed} / Không giới hạn`
                    : `${lobby.attemptsUsed} / ${exam.maxAttempts}`}
                  <span className="ml-1.5 text-xs font-normal text-slate-500 dark:text-slate-400">
                    (Thang {exam.totalPoints}đ)
                  </span>
                </span>
              </div>
            </div>

            {lobby.requiresAuth ? (
              <div className="mt-6 rounded-xl border border-blue-200 bg-blue-50 p-5 text-center">
                <p className="text-sm font-medium text-blue-900">
                  Bài thi yêu cầu đăng nhập tài khoản học sinh.
                </p>
                <Link
                  href={`/login?next=${encodeURIComponent(`/thi/${exam.slug}`)}`}
                  className="mt-3 inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-orange-500 px-5 py-3 text-sm font-semibold text-white transition hover:bg-orange-600"
                >
                  <span>Đăng nhập để làm bài</span>
                  <ChevronRight className="h-4 w-4" />
                </Link>
                <p className="mt-2.5 text-xs text-blue-800">
                  Chưa có tài khoản?{" "}
                  <Link
                    href={`/register?next=${encodeURIComponent(`/thi/${exam.slug}`)}`}
                    className="font-semibold underline"
                  >
                    Đăng ký ngay
                  </Link>
                </p>
              </div>
            ) : lobby.activeAttempt ? (
              <div className="mt-6 space-y-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                <p className="text-sm font-semibold text-emerald-900">
                  Bạn đang có bài làm chưa nộp (hết hạn lúc{" "}
                  {new Date(lobby.activeAttempt.expiresAt).toLocaleTimeString("vi-VN")}
                  ).
                </p>
                {startError && (
                  <p className="text-xs text-red-700">{startError}</p>
                )}
                <button
                  type="button"
                  disabled={starting}
                  onClick={() => void handleStart()}
                  className="inline-flex min-h-[48px] w-full items-center justify-center gap-1.5 rounded-xl bg-orange-500 px-5 py-3 text-sm font-semibold text-white transition hover:bg-orange-600 disabled:opacity-50"
                >
                  <span>{starting ? "Đang khôi phục..." : "Làm tiếp bài đang dở"}</span>
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            ) : canStartNew ? (
              <div className="mt-6 space-y-4">
                {lobby.classes.length > 0 && (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        Chọn lớp
                      </label>
                      <select
                        value={selectedClassId}
                        onChange={(e) => {
                          setSelectedClassId(e.target.value);
                          setRosterEntryId("");
                        }}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      >
                        {lobby.classes.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        Chọn tên trong danh sách lớp
                      </label>
                      <select
                        value={rosterEntryId}
                        onChange={(e) => setRosterEntryId(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      >
                        <option value="">-- Chọn học sinh --</option>
                        {activeClass?.rosterEntries.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.orderIndex}. {r.fullName}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}

                {!lobby.currentUser && !rosterEntryId && (
                  <div>
                    <label className="mb-1 flex items-center gap-1 text-xs font-semibold text-slate-700">
                      <UserCheck className="h-3.5 w-3.5" />
                      Họ và tên thí sinh
                    </label>
                    <input
                      type="text"
                      value={guestName}
                      onChange={(e) => setGuestName(e.target.value)}
                      placeholder="Nhập họ và tên của bạn"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                )}

                {exam.passwordRequired && (
                  <div>
                    <label className="mb-1 flex items-center gap-1 text-xs font-semibold text-slate-700">
                      <Lock className="h-3.5 w-3.5" />
                      Mật khẩu bài thi
                    </label>
                    <input
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Nhập mật khẩu do giáo viên cung cấp"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                )}

                {startError && (
                  <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                    {startError}
                  </div>
                )}

                <button
                  type="button"
                  disabled={starting}
                  onClick={() => void handleStart()}
                  className="inline-flex min-h-[48px] w-full items-center justify-center gap-1.5 rounded-xl bg-orange-500 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-orange-600 disabled:opacity-50"
                >
                  <span>{starting ? "Đang chuẩn bị đề thi..." : "Bắt đầu thi"}</span>
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-4 text-center text-sm text-slate-600">
                {exam.status === "NOT_OPEN" && exam.openAt ? (
                  <div className="space-y-1.5">
                    <p className="font-medium text-slate-800 dark:text-slate-100">
                      Bài thi sẽ mở lúc{" "}
                      <strong>{new Date(exam.openAt).toLocaleString("vi-VN")}</strong>.
                    </p>
                    <p className="font-mono text-base font-bold text-blue-700 dark:text-sky-300">
                      Còn {formatWaitCountdown(Date.parse(exam.openAt) - (nowMs + serverOffsetMs))}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Trang sẽ tự động cập nhật khi đến giờ mở thi.
                    </p>
                  </div>
                ) : (
                  <p>
                    {exam.status !== "OPEN"
                      ? "Bài thi hiện không trong thời gian mở."
                      : "Bạn đã sử dụng hết số lần làm bài cho phép."}
                  </p>
                )}
                <div className="mt-3 flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => void loadLobby({ silent: true })}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
                  >
                    <RotateCcw className="h-4 w-4" />
                    Kiểm tra lại
                  </button>
                  <Link
                    href="/"
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
                  >
                    <Home className="h-4 w-4" />
                    Về trang chủ
                  </Link>
                </div>
              </div>
            )}
          </div>

          {/* Subtle link to full student history */}
          {lobby.currentUser && (
            <div className="mt-4">
              <Link
                href="/student/history"
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-white/75 bg-white/75 px-4 py-2.5 text-sm font-semibold text-slate-800 shadow-xs backdrop-blur-md transition hover:bg-white dark:border-white/15 dark:bg-slate-900/65 dark:text-slate-100 dark:hover:bg-slate-800/80"
              >
                <History className="h-4 w-4 text-blue-600 dark:text-sky-400" />
                Xem lịch sử làm bài
              </Link>
            </div>
          )}

          {/* Compact warn-only supervision notice */}
          {(exam.enableSupervision || exam.blockCopyPaste) && (
            <div className="mt-4 w-full space-y-1 rounded-xl border border-amber-300/60 bg-amber-50/80 p-3.5 text-xs text-amber-950 backdrop-blur-md dark:border-amber-400/25 dark:bg-amber-950/35 dark:text-amber-100">
              <div className="flex items-center gap-1.5 font-semibold">
                <ShieldCheck className="h-4 w-4 text-amber-700 dark:text-amber-300" />
                Quy định giám sát bài thi
              </div>
              {exam.enableSupervision && (
                <p>
                  • Bắt buộc chế độ Toàn màn hình trong suốt quá trình làm bài; nếu thoát toàn màn hình, chuyển tab/ứng dụng, sao chép hoặc chụp ảnh màn hình, hệ thống sẽ hiển thị nhắc nhở, yêu cầu quay lại Toàn màn hình và ghi nhận số lần vi phạm để báo về nhà trường / giáo viên bộ môn (không đuổi khỏi bài thi).
                </p>
              )}
              {exam.blockCopyPaste && (
                <p>• Vô hiệu hóa thao tác sao chép, cắt, dán và chuột phải trong lúc làm bài.</p>
              )}
            </div>
          )}

          {/* Finished attempts on this exam */}
          {lobby.currentUser && (lobby.finishedAttempts?.length ?? 0) > 0 && (
            <section className="mt-5 w-full rounded-2xl border border-white/75 bg-white/75 p-5 shadow-sm backdrop-blur-md dark:border-white/12 dark:bg-slate-900/70">
              <h2 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-50">
                <History className="h-4 w-4 text-blue-600 dark:text-sky-400" />
                Các lần đã nộp ({lobby.finishedAttempts?.length ?? 0})
              </h2>

              <div className="space-y-2.5">
                {lobby.finishedAttempts?.map((att) => {
                  const meta = getAttemptStatusMeta(att.status);
                  const timeText = att.submittedAt
                    ? `Nộp lúc ${new Date(att.submittedAt).toLocaleString("vi-VN")}`
                    : `Bắt đầu lúc ${new Date(att.startedAt).toLocaleString("vi-VN")}`;
                  return (
                    <div
                      key={att.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-slate-50/75 p-3.5 dark:border-white/10 dark:bg-slate-950/50"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                            Lần {att.attemptNumber}
                          </span>
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${meta.className}`}
                          >
                            {meta.label}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-300">{timeText}</p>
                        <p className="text-xs font-medium text-slate-700 dark:text-slate-200">
                          {att.canViewScore ? (
                            att.totalScore !== null ? (
                              <span className="text-emerald-700 dark:text-emerald-300">
                                Điểm: {att.totalScore} / {att.maxPoints}
                              </span>
                            ) : (
                              <span className="text-slate-600 dark:text-slate-300">Đang chờ chấm điểm</span>
                            )
                          ) : (
                            <span className="text-amber-700 dark:text-amber-300">
                              {att.scoreHiddenReason || "Điểm đang được ẩn"}
                            </span>
                          )}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleReviewAttempt(att.id)}
                        className="inline-flex min-h-[42px] shrink-0 items-center gap-2 rounded-xl border border-blue-200 bg-white px-4 py-2 text-sm font-semibold text-blue-700 hover:bg-blue-50 dark:border-sky-400/30 dark:bg-sky-500/15 dark:text-sky-300 dark:hover:bg-sky-500/25"
                      >
                        <Eye className="h-4 w-4" />
                        Xem lại bài làm
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {!lobby.requiresAuth && (
            <ExamLeaderboard slug={exam.slug} className="mt-5 w-full" />
          )}
        </main>
      </div>

      {reviewOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
          onClick={() => setReviewOpen(false)}
        >
          <div
            className="max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-slate-200 bg-slate-50 p-4 shadow-2xl sm:p-6 dark:border-slate-700 dark:bg-slate-950"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between gap-3 border-b border-slate-200 pb-3 dark:border-slate-800">
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Chi tiết bài làm — {exam.title}
              </h2>
              <button
                type="button"
                onClick={() => setReviewOpen(false)}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <X className="h-4 w-4" />
                Đóng
              </button>
            </div>

            {reviewLoading ? (
              <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400">
                Đang tải chi tiết bài làm...
              </div>
            ) : reviewError ? (
              <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
                {reviewError}
              </div>
            ) : reviewData ? (
              <AttemptResultView
                result={reviewData.result}
                examTitle={reviewData.examTitle}
                examSlug={exam.slug}
                currentAttemptId={reviewData.result.attemptId}
              />
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
