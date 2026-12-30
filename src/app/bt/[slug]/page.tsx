"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import FileViewer, { fileUrl } from "@/components/viewer/FileViewer";
import StudentDrawingPad, {
  type QueuedSubmissionFile,
} from "@/components/homework/StudentDrawingPad";
import type { AnnotationItem } from "@/lib/homework-grading";

interface Attachment {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  storageKey: string;
}

interface RosterEntry {
  id: string;
  classId: string;
  orderIndex: number;
  fullName: string;
  dateOfBirth: string | null;
  note: string | null;
  isBound: boolean;
  isBoundToCurrentUser: boolean;
}

interface ClassInfo {
  id: string;
  name: string;
  classCode: string;
  rosterEntries: RosterEntry[];
}

interface SubmissionFileItem {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  storageKey: string;
  rotationDeg: number;
  annotations: AnnotationItem[] | null;
}

interface SubmissionData {
  id: string;
  status: string;
  submittedAt: string;
  isLate: boolean;
  resubmitRequested: boolean;
  score: number | null;
  teacherComment: string | null;
  feedbackFileKey: string | null;
  guestName: string | null;
  rosterEntry: { id: string; fullName: string; classId: string } | null;
  files: SubmissionFileItem[];
}

interface HomeworkData {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  deadline: string | null;
  allowLateSubmission: boolean;
  requireLogin: boolean;
  maxScore: number;
  teacherName: string;
  attachments: Attachment[];
}

interface BtPayload {
  homework: HomeworkData;
  requiresAuth: boolean;
  currentUser: { userId: string; fullName: string; role: string } | null;
  classes: ClassInfo[];
  boundRosterEntryId: string | null;
  submission: SubmissionData | null;
  statusLabel: string;
  canSubmit: { allowed: boolean; isLate: boolean };
}

function statusBadgeClass(label: string) {
  switch (label) {
    case "Đã chấm":
      return "bg-green-100 text-green-800";
    case "Đã nộp":
      return "bg-blue-100 text-blue-800";
    case "Nộp muộn":
      return "bg-amber-100 text-amber-800";
    case "Yêu cầu nộp lại":
      return "bg-rose-100 text-rose-800";
    default:
      return "bg-slate-100 text-slate-700";
  }
}

export default function StudentHomeworkPage() {
  const params = useParams<{ slug: string }>();
  const slug = params.slug;

  const [data, setData] = useState<BtPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedClassId, setSelectedClassId] = useState("");
  const [selectedRosterId, setSelectedRosterId] = useState("");
  const [guestName, setGuestName] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [successMsg, setSuccessMsg] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/bt/${encodeURIComponent(slug)}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Không thể tải bài tập.");
        setData(null);
        return;
      }
      setData(json);
      if (json.boundRosterEntryId) {
        setSelectedRosterId(json.boundRosterEntryId);
      } else if (json.submission?.rosterEntry?.id) {
        setSelectedRosterId(json.submission.rosterEntry.id);
      }
      if (json.submission?.guestName) {
        setGuestName(json.submission.guestName);
      }
      if (json.classes?.length === 1) {
        setSelectedClassId(json.classes[0].id);
      }
    } catch {
      setError("Không thể kết nối máy chủ.");
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleSubmit(files: QueuedSubmissionFile[]) {
    if (!data) return;
    setSubmitting(true);
    setSuccessMsg("");
    try {
      const res = await fetch(`/api/bt/${encodeURIComponent(slug)}/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rosterEntryId: selectedRosterId || undefined,
          guestName: guestName.trim() || undefined,
          files,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.error || "Không thể nộp bài.");
      }
      setSuccessMsg("Đã nộp bài thành công!");
      await load();
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <main className="mx-auto max-w-4xl px-4 py-10 text-sm text-slate-500">
        Đang tải bài tập...
      </main>
    );
  }

  if (error || !data) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-12 space-y-4">
        <Link
          href="/"
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          ← Về trang chủ
        </Link>
        <div className="rounded-xl border border-red-200 bg-white p-6 text-center">
          <p className="font-medium text-red-700">{error || "Không tìm thấy bài tập."}</p>
        </div>
      </main>
    );
  }

  const { homework, requiresAuth, currentUser, classes, boundRosterEntryId, submission, statusLabel, canSubmit } =
    data;

  if (requiresAuth) {
    return (
      <main className="mx-auto max-w-xl px-4 py-12 space-y-4">
        <Link
          href="/"
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          ← Về trang chủ
        </Link>
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h1 className="text-xl font-bold text-slate-900">{homework.title}</h1>
          <p className="mt-1 text-sm text-slate-500">Giáo viên: {homework.teacherName}</p>
          {homework.deadline && (
            <p className="mt-1 text-sm text-slate-500">
              Hạn nộp: {new Date(homework.deadline).toLocaleString("vi-VN")}
            </p>
          )}
          <div className="mt-5 rounded-lg bg-amber-50 p-4 text-sm text-amber-800">
            Bài tập này yêu cầu đăng nhập để xem nội dung và nộp bài.
          </div>
          <div className="mt-5 flex gap-3">
            <Link
              href={`/login?next=${encodeURIComponent(`/bt/${homework.slug}`)}`}
              className="inline-flex min-h-[44px] items-center rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
            >
              Đăng nhập
            </Link>
            <Link
              href={`/register?next=${encodeURIComponent(`/bt/${homework.slug}`)}`}
              className="inline-flex min-h-[44px] items-center rounded-xl border border-slate-300 px-5 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Đăng ký
            </Link>
          </div>
        </div>
      </main>
    );
  }

  const activeClass =
    classes.find((c) => c.id === selectedClassId) ??
    (classes.length === 1 ? classes[0] : null);
  const needsRosterPick =
    !boundRosterEntryId &&
    classes.some((c) => c.rosterEntries.length > 0);

  return (
    <main className="mx-auto max-w-4xl space-y-6 px-4 py-8">
      <div className="flex items-center justify-between gap-3">
        <Link
          href="/"
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          ← Về trang chủ
        </Link>
        {currentUser && (
          <Link
            href={currentUser.role === "TEACHER" ? "/teacher" : "/student"}
            className="text-sm font-medium text-blue-600 hover:underline"
          >
            Bảng điều khiển
          </Link>
        )}
      </div>

      <header className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">{homework.title}</h1>
            <p className="mt-1 text-sm text-slate-500">
              Giáo viên: <span className="font-medium text-slate-700">{homework.teacherName}</span>
              {" · "}Thang điểm: <span className="font-medium text-slate-700">{homework.maxScore}</span>
            </p>
            {homework.deadline && (
              <p className="mt-1 text-sm text-slate-500">
                Hạn nộp: {new Date(homework.deadline).toLocaleString("vi-VN")}
                {homework.allowLateSubmission ? " (Cho phép nộp muộn)" : ""}
              </p>
            )}
          </div>
          <span
            className={`rounded-full px-3 py-1 text-xs font-semibold ${statusBadgeClass(statusLabel)}`}
          >
            {statusLabel}
          </span>
        </div>

        {homework.description && (
          <p className="mt-4 whitespace-pre-wrap rounded-lg bg-slate-50 p-3 text-sm text-slate-700">
            {homework.description}
          </p>
        )}

        {homework.attachments.length > 0 && (
          <section className="mt-5 space-y-4">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
              Đề bài / Tài liệu đính kèm
            </h2>
            {homework.attachments.map((att) => (
              <div key={att.id} className="space-y-1">
                <p className="text-xs font-medium text-slate-600">{att.fileName}</p>
                <FileViewer
                  storageKey={att.storageKey}
                  fileName={att.fileName}
                  mimeType={att.mimeType}
                />
              </div>
            ))}
          </section>
        )}
      </header>

      {submission && (
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          {successMsg && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800">
              <span className="font-medium">{successMsg}</span>
              <Link
                href="/"
                className="inline-flex min-h-[42px] items-center rounded-xl bg-green-700 px-4 py-2 text-sm font-semibold text-white hover:bg-green-800"
              >
                ← Về trang chủ
              </Link>
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold text-slate-900">Bài đã nộp</h2>
            <span className="text-xs text-slate-500">
              Nộp lúc {new Date(submission.submittedAt).toLocaleString("vi-VN")}
            </span>
          </div>

          {submission.status === "GRADED" ? (
            (submission.score !== null ||
              submission.teacherComment ||
              submission.feedbackFileKey) && (
              <div className="space-y-2 rounded-xl border border-green-200 bg-green-50 p-4 text-sm">
                {submission.score !== null && (
                  <p className="text-base font-bold text-green-800">
                    Điểm: {submission.score} / {homework.maxScore}
                  </p>
                )}
                {submission.teacherComment && (
                  <div>
                    <p className="font-semibold text-slate-700">Lời phê của giáo viên:</p>
                    <p className="whitespace-pre-wrap text-slate-800">
                      {submission.teacherComment}
                    </p>
                  </div>
                )}
                {submission.feedbackFileKey && (
                  <div>
                    <a
                      href={fileUrl(submission.feedbackFileKey)}
                      target="_blank"
                      rel="noreferrer"
                      className="font-medium text-blue-600 underline"
                    >
                      Xem tệp nhận xét từ giáo viên
                    </a>
                  </div>
                )}
              </div>
            )
          ) : (
            <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
              <p className="font-semibold">
                {submission.resubmitRequested
                  ? "Đang chờ nộp lại bài"
                  : "Chờ chấm"}
              </p>
              <p className="mt-0.5 text-xs text-blue-800">
                {submission.resubmitRequested
                  ? "Giáo viên đã yêu cầu nộp lại bài. Sau khi bạn tải tệp mới lên, điểm lần nộp mới sẽ được chấm lại."
                  : "Bài làm hiện tại đang chờ giáo viên chấm điểm."}
              </p>
            </div>
          )}

          <div className="space-y-4">
            {submission.files.map((f) => (
              <div key={f.id} className="space-y-1">
                <p className="text-xs font-medium text-slate-600">{f.fileName}</p>
                <FileViewer
                  storageKey={f.storageKey}
                  fileName={f.fileName}
                  mimeType={f.mimeType}
                  rotationDeg={f.rotationDeg}
                  annotations={f.annotations}
                />
              </div>
            ))}
          </div>

          <div className="flex justify-end border-t border-slate-100 pt-3">
            <Link
              href="/"
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              ← Về trang chủ
            </Link>
          </div>
        </section>
      )}

      {canSubmit.allowed ? (
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-semibold text-slate-900">
            {submission ? "Nộp lại bài làm" : "Nộp bài tập"}
          </h2>

          {submission?.resubmitRequested && (
            <div className="space-y-1 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800">
              <p className="font-medium">Giáo viên đã yêu cầu bạn nộp lại bài này.</p>
              {submission.teacherComment && (
                <p className="whitespace-pre-wrap text-xs">
                  Hướng dẫn nộp lại: {submission.teacherComment}
                </p>
              )}
            </div>
          )}
          {canSubmit.isLate && (
            <div className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
              Đã qua hạn nộp — bài nộp sẽ được ghi nhận là Nộp muộn.
            </div>
          )}
          {successMsg && (
            <div className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">
              {successMsg}
            </div>
          )}

          {currentUser ? (
            <p className="text-sm text-slate-600">
              Tài khoản: <span className="font-semibold text-slate-900">{currentUser.fullName}</span>
            </p>
          ) : (
            <div className="space-y-3">
              <label className="block text-sm">
                <span className="font-medium text-slate-700">Họ và tên học sinh</span>
                <input
                  type="text"
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                  placeholder="Nhập họ tên (nếu không có trong danh sách lớp)"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </label>
            </div>
          )}

          {needsRosterPick && (
            <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm">
              <p className="font-medium text-slate-700">
                Chọn tên của bạn trong danh sách lớp (“Đây là tôi”)
              </p>
              {classes.length > 1 && (
                <select
                  value={selectedClassId}
                  onChange={(e) => {
                    setSelectedClassId(e.target.value);
                    setSelectedRosterId("");
                  }}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                >
                  <option value="">-- Chọn lớp --</option>
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.classCode})
                    </option>
                  ))}
                </select>
              )}
              {activeClass && (
                <select
                  value={selectedRosterId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setSelectedRosterId(id);
                    const found = activeClass.rosterEntries.find((r) => r.id === id);
                    if (found && !currentUser) setGuestName(found.fullName);
                  }}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                >
                  <option value="">-- Chọn học sinh --</option>
                  {activeClass.rosterEntries.map((r) => (
                    <option
                      key={r.id}
                      value={r.id}
                      disabled={Boolean(currentUser && r.isBound && !r.isBoundToCurrentUser)}
                    >
                      {r.orderIndex}. {r.fullName}
                      {r.dateOfBirth ? ` (${r.dateOfBirth})` : ""}
                      {currentUser && r.isBound && !r.isBoundToCurrentUser
                        ? " - Đã liên kết"
                        : ""}
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}

          <StudentDrawingPad
            onSubmit={handleSubmit}
            submitting={submitting}
            submitLabel={submission ? "Nộp lại bài" : "Nộp bài"}
          />
        </section>
      ) : (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-600">
          {submission?.status === "GRADED"
            ? "Bài tập đã được giáo viên chấm điểm."
            : "Đã hết hạn nộp bài tập này."}
        </section>
      )}
    </main>
  );
}
