"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  Clock,
  Home,
  Lock,
  Play,
  RotateCcw,
  ShieldCheck,
  UserCheck,
} from "lucide-react";
import ExamRunner, { type RunnerStartPayload } from "@/components/exam/ExamRunner";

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

interface LobbyResponse {
  exam: ExamLobbyInfo;
  requiresAuth: boolean;
  currentUser?: { userId: string; role: string } | null;
  classes: ClassroomItem[];
  activeAttempt: { id: string; expiresAt: string } | null;
  attemptsUsed: number;
  finishedAttempts?: Array<{ id: string; attemptNumber: number; status: string }>;
}

export default function StudentExamPage() {
  const params = useParams<{ slug: string }>();
  const slug = params?.slug;

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lobby, setLobby] = useState<LobbyResponse | null>(null);

  const [selectedClassId, setSelectedClassId] = useState<string>("");
  const [rosterEntryId, setRosterEntryId] = useState<string>("");
  const [guestName, setGuestName] = useState("");
  const [password, setPassword] = useState("");
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  const [runnerData, setRunnerData] = useState<RunnerStartPayload | null>(null);

  const loadLobby = useCallback(async () => {
    if (!slug) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/thi/${slug}`, { cache: "no-store" });
      const data = (await res.json()) as LobbyResponse & { error?: string };
      if (!res.ok) {
        setError(data.error || "Không thể tải thông tin đề thi.");
        return;
      }
      setLobby(data);
      if (data.classes?.length > 0) {
        setSelectedClassId(data.classes[0].id);
        if (data.currentUser) {
          for (const cls of data.classes) {
            const bound = cls.rosterEntries.find(
              (r) => r.studentId === data.currentUser?.userId
            );
            if (bound) {
              setSelectedClassId(cls.id);
              setRosterEntryId(bound.id);
              break;
            }
          }
        }
      }
    } catch {
      setError("Lỗi kết nối khi tải đề thi.");
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    void loadLobby();
  }, [loadLobby]);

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
      <main className="mx-auto flex min-h-screen max-w-2xl items-center justify-center px-4">
        <div className="text-sm text-slate-500">Đang tải thông tin bài thi...</div>
      </main>
    );
  }

  if (error || !lobby) {
    return (
      <main className="mx-auto flex min-h-screen max-w-2xl items-center justify-center px-4">
        <div className="w-full rounded-xl border border-red-200 bg-white p-6 text-center shadow-sm">
          <h1 className="text-lg font-bold text-red-700">
            {error || "Không tìm thấy bài thi."}
          </h1>
        </div>
      </main>
    );
  }

  const { exam } = lobby;
  const activeClass = lobby.classes.find((c) => c.id === selectedClassId);
  const canStartNew =
    exam.status === "OPEN" &&
    (exam.maxAttempts === 0 || lobby.attemptsUsed < exam.maxAttempts);

  return (
    <main className="mx-auto min-h-screen max-w-2xl px-4 py-10">
      <div className="mb-4 flex items-center justify-between">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <Home className="h-3.5 w-3.5" />
          Về trang chủ
        </Link>
      </div>
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">
            {exam.mode === "PDF_SHEET" ? "Đề thi PDF" : "Đề thi trực tuyến"}
          </span>
          <span
            className={`rounded-full px-3 py-1 text-xs font-semibold ${
              exam.status === "OPEN"
                ? "bg-emerald-50 text-emerald-700"
                : "bg-amber-50 text-amber-800"
            }`}
          >
            {exam.status === "OPEN"
              ? "Đang mở"
              : exam.status === "NOT_OPEN"
                ? "Chưa mở"
                : "Đã đóng"}
          </span>
        </div>

        <h1 className="mt-3 text-2xl font-bold text-slate-900">{exam.title}</h1>
        {exam.description && (
          <p className="mt-2 text-sm text-slate-600">{exam.description}</p>
        )}

        <div className="mt-5 grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-4 text-sm sm:grid-cols-3">
          <div>
            <div className="text-xs text-slate-500">Giáo viên</div>
            <div className="font-semibold text-slate-800">{exam.teacherName}</div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Thời gian làm bài</div>
            <div className="inline-flex items-center gap-1 font-semibold text-slate-800">
              <Clock className="h-3.5 w-3.5 text-blue-600" />
              {exam.durationMinutes} phút
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Số lần làm bài</div>
            <div className="font-semibold text-slate-800">
              {exam.maxAttempts === 0
                ? `${lobby.attemptsUsed} / Không giới hạn`
                : `${lobby.attemptsUsed} / ${exam.maxAttempts}`}
            </div>
          </div>
        </div>

        {(exam.enableSupervision || exam.blockCopyPaste) && (
          <div className="mt-4 space-y-1.5 rounded-xl border border-amber-200 bg-amber-50/70 p-4 text-xs text-amber-900">
            <div className="flex items-center gap-1.5 font-semibold">
              <ShieldCheck className="h-4 w-4 text-amber-700" />
              Quy định giám sát bài thi
            </div>
            {exam.enableSupervision && (
              <p>• Bắt buộc chế độ Toàn màn hình trong suốt quá trình làm bài; thoát toàn màn hình, chuyển tab/ứng dụng hoặc chụp ảnh màn hình sẽ <span className="font-semibold text-red-700">bị đuổi khỏi bài thi và khóa bài ngay lập tức</span>.</p>
            )}
            {exam.blockCopyPaste && (
              <p>• Vô hiệu hóa thao tác sao chép, cắt, dán và chuột phải trong lúc làm bài.</p>
            )}
          </div>
        )}

        {lobby.requiresAuth ? (
          <div className="mt-6 rounded-xl border border-blue-200 bg-blue-50 p-5 text-center">
            <p className="text-sm font-medium text-blue-900">
              Bài thi yêu cầu đăng nhập tài khoản học sinh.
            </p>
            <Link
              href={`/login?next=${encodeURIComponent(`/thi/${exam.slug}`)}`}
              className="mt-3 inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
            >
              Đăng nhập để làm bài
            </Link>
          </div>
        ) : lobby.activeAttempt ? (
          <div className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50 p-5">
            <p className="text-sm font-semibold text-emerald-900">
              Bạn đang có một bài làm chưa nộp (hết hạn lúc{" "}
              {new Date(lobby.activeAttempt.expiresAt).toLocaleTimeString("vi-VN")}).
            </p>
            {startError && (
              <p className="mt-2 text-xs text-red-700">{startError}</p>
            )}
            <button
              type="button"
              disabled={starting}
              onClick={() => void handleStart()}
              className="mt-3 inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              <RotateCcw className="h-4 w-4" />
              {starting ? "Đang khôi phục..." : "Làm tiếp bài đang dở"}
            </button>
          </div>
        ) : canStartNew ? (
          <div className="mt-6 space-y-4 border-t border-slate-100 pt-5">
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
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              <Play className="h-4 w-4" />
              {starting ? "Đang chuẩn bị đề thi..." : "Bắt đầu làm bài"}
            </button>
          </div>
        ) : (
          <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-4 text-center text-sm text-slate-600">
            <p>
              {exam.status !== "OPEN"
                ? "Bài thi hiện không trong thời gian mở."
                : "Bạn đã sử dụng hết số lần làm bài cho phép."}
            </p>
            <Link
              href="/"
              className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
            >
              <Home className="h-3.5 w-3.5" />
              Về trang chủ
            </Link>
          </div>
        )}
      </div>
    </main>
  );
}
