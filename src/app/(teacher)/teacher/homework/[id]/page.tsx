"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import GradingCanvas, {
  type GradingSubmission,
  type SubmissionDraft,
} from "@/components/grading/GradingCanvas";
import FileViewer from "@/components/viewer/FileViewer";

interface AttachmentItem {
  id: string;
  fileName: string;
  mimeType: string;
  storageKey: string;
}

interface HomeworkDetail {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  deadline: string | null;
  allowLateSubmission: boolean;
  requireLogin: boolean;
  maxScore: number;
  attachments: AttachmentItem[];
  classes: Array<{ id: string; name: string; classCode: string }>;
}

interface SubmissionRow {
  key: string;
  classId: string | null;
  className: string | null;
  rosterEntryId: string | null;
  orderIndex: number;
  studentName: string;
  studentPhone: string | null;
  dateOfBirth: string | null;
  statusLabel: string;
  submission: (GradingSubmission & {
    submittedAt: string;
    isLate: boolean;
    resubmitRequested: boolean;
  }) | null;
}

interface SummaryCounts {
  total: number;
  submitted: number;
  late: number;
  graded: number;
  notSubmitted: number;
  resubmitRequested: number;
}

function statusPillClass(label: string) {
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
      return "bg-slate-100 text-slate-600";
  }
}

export default function TeacherHomeworkDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;

  const [homework, setHomework] = useState<HomeworkDetail | null>(null);
  const [rows, setRows] = useState<SubmissionRow[]>([]);
  const [summary, setSummary] = useState<SummaryCounts | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshError, setRefreshError] = useState("");
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [pendingSwitchKey, setPendingSwitchKey] = useState<string | null>(null);
  const [switchingSave, setSwitchingSave] = useState(false);
  const [classFilter, setClassFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [search, setSearch] = useState("");
  const [copied, setCopied] = useState(false);
  const [showAttachments, setShowAttachments] = useState(false);
  const [draftsBySubmissionId, setDraftsBySubmissionId] = useState<
    Record<string, SubmissionDraft>
  >({});
  const [dirtyBySubmissionId, setDirtyBySubmissionId] = useState<
    Record<string, boolean>
  >({});
  const saveActionRef = useRef<(() => Promise<boolean>) | null>(null);
  const hasHomeworkRef = useRef(false);

  const load = useCallback(async (): Promise<{ ok: boolean; error?: string }> => {
    if (!hasHomeworkRef.current) setLoading(true);
    setError("");
    setRefreshError("");
    try {
      const res = await fetch(`/api/homeworks/${encodeURIComponent(id)}/submissions`, {
        cache: "no-store",
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        const errMsg = json.error || "Không tải được dữ liệu bài tập.";
        if (hasHomeworkRef.current) {
          setRefreshError(errMsg);
        } else {
          setError(errMsg);
        }
        return { ok: false, error: errMsg };
      }
      hasHomeworkRef.current = true;
      setHomework(json.homework);
      const nextRows: SubmissionRow[] = json.rows ?? [];
      setRows(nextRows);
      setSummary(json.summary ?? null);
      setSelectedKey((prev) => {
        if (prev && nextRows.some((r) => r.key === prev && r.submission)) {
          return prev;
        }
        return nextRows.find((r) => r.submission)?.key ?? null;
      });
      return { ok: true };
    } catch {
      const errMsg = "Không thể kết nối máy chủ.";
      if (hasHomeworkRef.current) {
        setRefreshError(errMsg);
      } else {
        setError(errMsg);
      }
      return { ok: false, error: errMsg };
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (classFilter !== "ALL" && r.classId !== classFilter) return false;
      if (statusFilter !== "ALL" && r.statusLabel !== statusFilter) return false;
      if (q && !r.studentName.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [rows, classFilter, statusFilter, search]);

  const selectedRow = useMemo(
    () => rows.find((r) => r.key === selectedKey) ?? null,
    [rows, selectedKey]
  );

  const selectedInFiltered = useMemo(
    () => Boolean(selectedKey && filteredRows.some((r) => r.key === selectedKey)),
    [filteredRows, selectedKey]
  );

  const handleDraftChange = useCallback(
    (submissionId: string, draft: SubmissionDraft, dirty: boolean) => {
      setDraftsBySubmissionId((prev) => ({ ...prev, [submissionId]: draft }));
      setDirtyBySubmissionId((prev) => {
        if (Boolean(prev[submissionId]) === dirty) return prev;
        return { ...prev, [submissionId]: dirty };
      });
    },
    []
  );

  const currentSubmissionId = selectedRow?.submission?.id ?? null;
  const currentDirty = currentSubmissionId
    ? Boolean(dirtyBySubmissionId[currentSubmissionId])
    : false;

  function handleSelectRow(nextKey: string) {
    if (nextKey === selectedKey) return;
    if (currentDirty) {
      setPendingSwitchKey(nextKey);
      return;
    }
    setPendingSwitchKey(null);
    setSelectedKey(nextKey);
  }

  async function handleSaveAndSwitch() {
    if (!pendingSwitchKey) return;
    setSwitchingSave(true);
    try {
      const ok = saveActionRef.current ? await saveActionRef.current() : true;
      if (ok) {
        setSelectedKey(pendingSwitchKey);
        setPendingSwitchKey(null);
      }
    } finally {
      setSwitchingSave(false);
    }
  }

  function handleDiscardAndSwitch() {
    if (!pendingSwitchKey) return;
    if (currentSubmissionId) {
      setDraftsBySubmissionId((prev) => {
        const next = { ...prev };
        delete next[currentSubmissionId];
        return next;
      });
      setDirtyBySubmissionId((prev) => {
        const next = { ...prev };
        delete next[currentSubmissionId];
        return next;
      });
    }
    setSelectedKey(pendingSwitchKey);
    setPendingSwitchKey(null);
  }

  async function copyLink() {
    if (!homework) return;
    await navigator.clipboard?.writeText(`${window.location.origin}/bt/${homework.slug}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  if (loading && !homework) {
    return (
      <main className="mx-auto max-w-7xl px-4 py-10 text-sm text-slate-500">
        Đang tải dữ liệu...
      </main>
    );
  }

  if (error || !homework) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-10">
        <div className="rounded-xl border border-red-200 bg-white p-6 text-sm text-red-700">
          {error || "Không tìm thấy bài tập."}
        </div>
      </main>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex flex-wrap items-center gap-4">
            <Link
              href="/teacher/homework"
              className="text-sm font-medium text-slate-600 hover:text-slate-900"
            >
              ← Bài tập
            </Link>
            <div>
              <h1 className="text-lg font-bold text-slate-900">{homework.title}</h1>
              <p className="text-xs text-slate-500">
                Link nộp bài: <code>/bt/{homework.slug}</code>
                {homework.deadline
                  ? ` · Hạn: ${new Date(homework.deadline).toLocaleString("vi-VN")}`
                  : ""}
                {" · "}Thang điểm: {homework.maxScore}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs font-medium">
            <button
              type="button"
              onClick={copyLink}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-slate-700 hover:bg-slate-50"
            >
              {copied ? "Đã sao chép link" : "Sao chép link"}
            </button>
            {homework.attachments.length > 0 && (
              <button
                type="button"
                onClick={() => setShowAttachments((v) => !v)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-slate-700 hover:bg-slate-50"
              >
                {showAttachments
                  ? "Ẩn đề bài"
                  : `Xem đề bài (${homework.attachments.length})`}
              </button>
            )}
            <Link
              href={`/bt/${homework.slug}`}
              target="_blank"
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-slate-700 hover:bg-slate-50"
            >
              Mở trang học sinh
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-5 px-4 py-6">
        {showAttachments && homework.attachments.length > 0 && (
          <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
            <h2 className="text-sm font-semibold text-slate-800">Tệp đề bài</h2>
            {homework.attachments.map((att) => (
              <FileViewer
                key={att.id}
                storageKey={att.storageKey}
                fileName={att.fileName}
                mimeType={att.mimeType}
              />
            ))}
          </section>
        )}

        {summary && (
          <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <div className="rounded-xl border border-slate-200 bg-white p-3 text-center">
              <p className="text-xs text-slate-500">Tổng học sinh</p>
              <p className="text-xl font-bold text-slate-900">{summary.total}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3 text-center">
              <p className="text-xs text-slate-500">Đã chấm</p>
              <p className="text-xl font-bold text-green-700">{summary.graded}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3 text-center">
              <p className="text-xs text-slate-500">Đã nộp</p>
              <p className="text-xl font-bold text-blue-700">{summary.submitted}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3 text-center">
              <p className="text-xs text-slate-500">Nộp muộn</p>
              <p className="text-xl font-bold text-amber-700">{summary.late}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3 text-center">
              <p className="text-xs text-slate-500">Yêu cầu nộp lại</p>
              <p className="text-xl font-bold text-rose-700">
                {summary.resubmitRequested}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3 text-center">
              <p className="text-xs text-slate-500">Chưa nộp</p>
              <p className="text-xl font-bold text-slate-600">{summary.notSubmitted}</p>
            </div>
          </section>
        )}

        <div className="grid gap-6 xl:grid-cols-[380px_1fr]">
          <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 self-start">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-slate-900">DS nộp bài</h2>
              <span className="text-xs text-slate-500">
                {filteredRows.length} mục
              </span>
            </div>

            <div className="space-y-2 text-sm">
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm theo tên học sinh..."
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5"
              />
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={classFilter}
                  onChange={(e) => setClassFilter(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs"
                >
                  <option value="ALL">Tất cả lớp</option>
                  {homework.classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs"
                >
                  <option value="ALL">Tất cả trạng thái</option>
                  <option value="Đã nộp">Đã nộp</option>
                  <option value="Nộp muộn">Nộp muộn</option>
                  <option value="Đã chấm">Đã chấm</option>
                  <option value="Yêu cầu nộp lại">Yêu cầu nộp lại</option>
                  <option value="Chưa nộp">Chưa nộp</option>
                </select>
              </div>
            </div>

            <div className="max-h-[65vh] divide-y divide-slate-100 overflow-y-auto">
              {filteredRows.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500">
                  Không có học sinh phù hợp.
                </p>
              ) : (
                filteredRows.map((row) => {
                  const active = row.key === selectedKey;
                  const rowDirty = row.submission
                    ? Boolean(dirtyBySubmissionId[row.submission.id])
                    : false;
                  return (
                    <button
                      key={row.key}
                      type="button"
                      disabled={!row.submission}
                      onClick={() => handleSelectRow(row.key)}
                      className={`flex w-full items-center justify-between gap-2 px-2.5 py-2.5 text-left text-sm transition ${
                        active
                          ? "rounded-lg bg-blue-50"
                          : row.submission
                            ? "hover:bg-slate-50"
                            : "cursor-default opacity-70"
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="truncate font-medium text-slate-900">
                          {row.orderIndex}. {row.studentName}
                          {rowDirty && (
                            <span className="ml-1.5 inline-block rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                              Chưa lưu
                            </span>
                          )}
                        </p>
                        <p className="truncate text-xs text-slate-500">
                          {row.className ? `${row.className} · ` : ""}
                          {row.submission
                            ? `Nộp lúc ${new Date(row.submission.submittedAt).toLocaleString("vi-VN")}`
                            : "Chưa có bài nộp"}
                        </p>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${statusPillClass(row.statusLabel)}`}
                        >
                          {row.statusLabel}
                        </span>
                        {row.submission?.score !== null &&
                          row.submission?.score !== undefined && (
                            <span className="text-xs font-bold text-slate-800">
                              {row.submission.score} đ
                            </span>
                          )}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-4">
            {refreshError && (
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                <span>Không tải lại được danh sách mới nhất: {refreshError}</span>
                <button
                  type="button"
                  onClick={() => void load()}
                  className="font-semibold underline"
                >
                  Thử tải lại
                </button>
              </div>
            )}

            {selectedRow?.submission ? (
              <div className="space-y-4">
                {!selectedInFiltered && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                    <span>
                      <strong>Đang chấm bài ngoài bộ lọc</strong> — học sinh này hiện đang bị ẩn bởi ô tìm kiếm hoặc bộ lọc bên trái.
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setSearch("");
                        setClassFilter("ALL");
                        setStatusFilter("ALL");
                      }}
                      className="font-semibold underline"
                    >
                      Xóa bộ lọc
                    </button>
                  </div>
                )}

                {pendingSwitchKey && (
                  <div
                    role="alertdialog"
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950"
                  >
                    <span>
                      Bài của <strong>{selectedRow.studentName}</strong> có thay đổi chưa lưu. Bạn muốn làm gì trước khi chuyển?
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={switchingSave}
                        onClick={() => void handleSaveAndSwitch()}
                        className="rounded-lg bg-blue-600 px-3 py-1.5 font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                      >
                        {switchingSave ? "Đang lưu..." : "Lưu và chuyển"}
                      </button>
                      <button
                        type="button"
                        disabled={switchingSave}
                        onClick={handleDiscardAndSwitch}
                        className="rounded-lg border border-red-300 bg-white px-3 py-1.5 font-semibold text-red-700 hover:bg-red-50"
                      >
                        Bỏ thay đổi
                      </button>
                      <button
                        type="button"
                        disabled={switchingSave}
                        onClick={() => setPendingSwitchKey(null)}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        Ở lại
                      </button>
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
                  <div>
                    <h2 className="text-base font-bold text-slate-900">
                      Chấm bài: {selectedRow.studentName}
                    </h2>
                    <p className="text-xs text-slate-500">
                      {selectedRow.className ? `${selectedRow.className} · ` : ""}
                      Trạng thái: {selectedRow.statusLabel}
                    </p>
                  </div>
                </div>

                <GradingCanvas
                  key={selectedRow.submission.id}
                  submission={selectedRow.submission}
                  maxScore={homework.maxScore}
                  studentLabel={`${selectedRow.studentName}${selectedRow.className ? ` · ${selectedRow.className}` : ""}`}
                  initialDraft={draftsBySubmissionId[selectedRow.submission.id]}
                  onDraftChange={handleDraftChange}
                  onSaved={load}
                  saveActionRef={saveActionRef}
                />
              </div>
            ) : (
              <div className="py-16 text-center text-sm text-slate-500">
                Chọn một học sinh đã nộp bài ở danh sách bên trái để chấm bài.
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
