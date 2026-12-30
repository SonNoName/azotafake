"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import FileViewer, { fileUrl } from "@/components/viewer/FileViewer";
import { suggestHomeworkScore, type AnnotationItem } from "@/lib/homework-grading";

export interface GradingFile {
  id: string;
  fileName: string;
  mimeType: string;
  storageKey: string;
  rotationDeg: number;
  annotations: AnnotationItem[] | null;
}

export interface GradingSubmission {
  id: string;
  score: number | null;
  teacherComment: string | null;
  feedbackFileKey: string | null;
  files: GradingFile[];
}

export interface SubmissionDraft {
  score: string;
  comment: string;
  feedbackKey: string;
  fileState: Record<string, { rot: number; ann: AnnotationItem[] }>;
}

function buildBaselineDraft(sub: GradingSubmission): SubmissionDraft {
  return {
    score: sub.score?.toString() ?? "",
    comment: sub.teacherComment ?? "",
    feedbackKey: sub.feedbackFileKey ?? "",
    fileState: Object.fromEntries(
      sub.files.map((f) => [
        f.id,
        { rot: f.rotationDeg || 0, ann: (f.annotations ?? []) as AnnotationItem[] },
      ])
    ),
  };
}

function isDraftEqual(a: SubmissionDraft, b: SubmissionDraft): boolean {
  if (a.score !== b.score || a.comment !== b.comment || a.feedbackKey !== b.feedbackKey) {
    return false;
  }
  const aKeys = Object.keys(a.fileState);
  const bKeys = Object.keys(b.fileState);
  if (aKeys.length !== bKeys.length) return false;
  for (const k of aKeys) {
    const av = a.fileState[k];
    const bv = b.fileState[k];
    if (!bv || av.rot !== bv.rot) return false;
    if (JSON.stringify(av.ann) !== JSON.stringify(bv.ann)) return false;
  }
  return true;
}

type Tool = "MARK" | "PATH" | "TEXT";
const BASE_W = 700;
const HIT = 0.04;

function uid() {
  return `a_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

function isImageFile(file?: GradingFile) {
  if (!file) return false;
  if (file.mimeType.startsWith("image/")) return true;
  return /\.(jpg|jpeg|png|webp|gif)$/i.test(file.fileName);
}

export default function GradingCanvas({
  submission,
  maxScore,
  studentLabel,
  initialDraft,
  onDraftChange,
  onSaved,
  saveActionRef,
}: {
  submission: GradingSubmission;
  maxScore: number;
  studentLabel?: string;
  initialDraft?: SubmissionDraft;
  onDraftChange?: (submissionId: string, draft: SubmissionDraft, dirty: boolean) => void;
  onSaved?: () => Promise<{ ok: boolean; error?: string } | void> | void;
  saveActionRef?: React.MutableRefObject<(() => Promise<boolean>) | null>;
}) {
  const files = submission.files;
  const baselineRef = useRef<SubmissionDraft>(buildBaselineDraft(submission));
  const seedDraft = initialDraft ?? baselineRef.current;

  const [state, setState] = useState<
    Record<string, { rot: number; ann: AnnotationItem[] }>
  >(() => seedDraft.fileState);
  const [idx, setIdx] = useState(0);
  const [tool, setTool] = useState<Tool>("MARK");
  const [zoom, setZoom] = useState(1);
  const [score, setScore] = useState<string>(seedDraft.score);
  const [comment, setComment] = useState(seedDraft.comment);
  const [feedbackKey, setFeedbackKey] = useState(seedDraft.feedbackKey);
  const [templates, setTemplates] = useState<string[]>([]);
  const [pendingText, setPendingText] = useState<{
    fileId: string;
    fileName: string;
    page: number;
    x: number;
    y: number;
  } | null>(null);
  const [textVal, setTextVal] = useState("");
  const [msg, setMsg] = useState("");
  const [saveError, setSaveError] = useState(false);
  const [retryAction, setRetryAction] = useState<"save" | "resubmit" | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploadingFeedback, setUploadingFeedback] = useState(false);
  const [feedbackUploadError, setFeedbackUploadError] = useState("");
  const [pendingFeedbackFile, setPendingFeedbackFile] = useState<File | null>(null);
  const [nat, setNat] = useState<{ w: number; h: number } | null>(null);
  const outerRef = useRef<HTMLDivElement>(null);
  const drawing = useRef<AnnotationItem | null>(null);
  const activeUploadPromiseRef = useRef<Promise<string | null> | null>(null);
  const uploadSeqRef = useRef(0);
  const [, force] = useState(0);

  useEffect(() => {
    const nextBaseline = buildBaselineDraft(submission);
    baselineRef.current = nextBaseline;
    if (initialDraft) {
      setState(initialDraft.fileState);
      setScore(initialDraft.score);
      setComment(initialDraft.comment);
      setFeedbackKey(initialDraft.feedbackKey);
    } else {
      setState(nextBaseline.fileState);
      setScore(nextBaseline.score);
      setComment(nextBaseline.comment);
      setFeedbackKey(nextBaseline.feedbackKey);
    }
    setIdx(0);
    setPendingText(null);
    setMsg("");
    setSaveError(false);
    setRetryAction(null);
    setFeedbackUploadError("");
    setPendingFeedbackFile(null);
    setNat(null);
    // Only reset when switching submission ID or fresh server submission timestamp/fields
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [submission.id]);

  useEffect(() => {
    const draft: SubmissionDraft = { score, comment, feedbackKey, fileState: state };
    onDraftChange?.(submission.id, draft, !isDraftEqual(draft, baselineRef.current));
  }, [submission.id, score, comment, feedbackKey, state, onDraftChange]);

  const file = files[idx];
  const cur = file ? state[file.id] : undefined;
  const isImage = isImageFile(file);

  useEffect(() => {
    fetch("/api/comment-templates")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        const list = d?.templates ?? d?.items ?? [];
        setTemplates(
          list
            .map((t: { content?: string; text?: string }) => t.content ?? t.text ?? "")
            .filter(Boolean)
        );
      })
      .catch(() => {});
  }, []);

  useEffect(() => setNat(null), [idx]);

  const allAnn = useMemo(() => Object.values(state).flatMap((s) => s.ann), [state]);
  const suggested = suggestHomeworkScore(allAnn, maxScore);

  const dw = BASE_W * zoom;
  const dh = nat ? (dw * nat.h) / nat.w : dw;
  const rot = cur?.rot ?? 0;
  const swap = rot === 90 || rot === 270;
  const ow = swap ? dh : dw;
  const oh = swap ? dw : dh;

  function setAnn(fn: (a: AnnotationItem[]) => AnnotationItem[]) {
    if (!file) return;
    setState((s) => ({
      ...s,
      [file.id]: { ...s[file.id], ann: fn(s[file.id]?.ann ?? []) },
    }));
  }

  function toNorm(e: React.PointerEvent | React.MouseEvent) {
    const r = outerRef.current!.getBoundingClientRect();
    const rx = e.clientX - r.left - r.width / 2;
    const ry = e.clientY - r.top - r.height / 2;
    const t = (-rot * Math.PI) / 180;
    const ux = rx * Math.cos(t) - ry * Math.sin(t);
    const uy = rx * Math.sin(t) + ry * Math.cos(t);
    const x = Math.min(1, Math.max(0, (ux + dw / 2) / dw));
    const y = Math.min(1, Math.max(0, (uy + dh / 2) / dh));
    return { x, y };
  }

  function onPointerDown(e: React.PointerEvent) {
    if (!isImage || !nat || !cur) return;
    const p = toNorm(e);
    if (tool === "PATH") {
      (e.target as Element).setPointerCapture?.(e.pointerId);
      drawing.current = {
        id: uid(),
        type: "PATH",
        page: idx + 1,
        x: p.x,
        y: p.y,
        points: [p],
        color: "#e11d48",
        strokeWidth: 3,
      };
      force((n) => n + 1);
    } else if (tool === "TEXT") {
      setPendingText({
        fileId: file.id,
        fileName: file.fileName,
        page: idx + 1,
        x: p.x,
        y: p.y,
      });
      setTextVal("");
    } else {
      const hit = cur.ann.find(
        (a) =>
          (a.type === "CHECK" || a.type === "CROSS") &&
          Math.hypot(a.x - p.x, a.y - p.y) < HIT
      );
      if (!hit) {
        setAnn((a) => [
          ...a,
          { id: uid(), type: "CHECK", page: idx + 1, x: p.x, y: p.y },
        ]);
      } else if (hit.type === "CHECK") {
        setAnn((a) =>
          a.map((m) => (m.id === hit.id ? { ...m, type: "CROSS" } : m))
        );
      } else {
        setAnn((a) => a.filter((m) => m.id !== hit.id));
      }
    }
  }

  function onPointerMove(e: React.PointerEvent) {
    if (!drawing.current) return;
    drawing.current.points!.push(toNorm(e));
    force((n) => n + 1);
  }

  function onPointerUp() {
    const d = drawing.current;
    drawing.current = null;
    if (d && d.points!.length > 1) setAnn((a) => [...a, d]);
    force((n) => n + 1);
  }

  function commitText() {
    if (pendingText && textVal.trim()) {
      const targetId = pendingText.fileId;
      setState((s) => ({
        ...s,
        [targetId]: {
          rot: s[targetId]?.rot ?? 0,
          ann: [
            ...(s[targetId]?.ann ?? []),
            {
              id: uid(),
              type: "TEXT",
              page: pendingText.page,
              x: pendingText.x,
              y: pendingText.y,
              text: textVal.trim(),
              color: "#1d4ed8",
            },
          ],
        },
      }));
    }
    setPendingText(null);
    setTextVal("");
  }

  function rotate() {
    if (!file) return;
    setState((s) => ({
      ...s,
      [file.id]: { ...s[file.id], rot: (s[file.id].rot + 90) % 360 },
    }));
  }

  function uploadFeedback(f: File | undefined): Promise<string | null> {
    if (!f) return Promise.resolve(feedbackKey || null);
    const seq = ++uploadSeqRef.current;
    setPendingFeedbackFile(f);
    setUploadingFeedback(true);
    setFeedbackUploadError("");

    const promise = (async (): Promise<string | null> => {
      try {
        const fd = new FormData();
        fd.append("file", f);
        fd.append("folder", "feedback");
        const r = await fetch("/api/files/upload", { method: "POST", body: fd });
        const d = await r.json().catch(() => ({}));
        if (seq !== uploadSeqRef.current) {
          return null;
        }
        if (r.ok && d.storageKey) {
          setFeedbackKey(d.storageKey);
          setPendingFeedbackFile(null);
          return d.storageKey as string;
        }
        setFeedbackUploadError(d.error ?? "Chưa tải được tệp nhận xét.");
        return null;
      } catch {
        if (seq === uploadSeqRef.current) {
          setFeedbackUploadError("Mất kết nối khi tải tệp nhận xét.");
        }
        return null;
      } finally {
        if (seq === uploadSeqRef.current) {
          setUploadingFeedback(false);
          activeUploadPromiseRef.current = null;
        }
      }
    })();

    activeUploadPromiseRef.current = promise;
    return promise;
  }

  async function save(): Promise<boolean> {
    if (saving) return false;
    setSaving(true);
    setSaveError(false);
    setRetryAction(null);
    setMsg("Đang lưu...");

    let effectiveFeedbackKey = feedbackKey;
    if (activeUploadPromiseRef.current) {
      setMsg("Đang tải tệp nhận xét, sẽ tự động lưu sau khi hoàn tất...");
      const uploadedKey = await activeUploadPromiseRef.current;
      if (!uploadedKey) {
        setSaveError(true);
        setRetryAction("save");
        setMsg("Chưa lưu được vì tải tệp nhận xét thất bại. Hãy thử lại tải tệp hoặc bỏ tệp lỗi.");
        setSaving(false);
        return false;
      }
      effectiveFeedbackKey = uploadedKey;
    }

    try {
      const r = await fetch(`/api/submissions/${submission.id}/grade`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          score: score === "" ? null : Number(score),
          teacherComment: comment,
          feedbackFileKey: effectiveFeedbackKey || null,
          files: files.map((f) => ({
            id: f.id,
            rotationDeg: state[f.id]?.rot ?? 0,
            annotations: state[f.id]?.ann ?? [],
          })),
        }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        setSaveError(true);
        setRetryAction("save");
        setMsg(d.error ?? "Chưa lưu được dữ liệu.");
        return false;
      }
      const savedDraft: SubmissionDraft = {
        score,
        comment,
        feedbackKey: effectiveFeedbackKey,
        fileState: state,
      };
      baselineRef.current = savedDraft;
      onDraftChange?.(submission.id, savedDraft, false);

      const reloadResult = await onSaved?.();
      if (reloadResult && !reloadResult.ok) {
        setSaveError(false);
        setMsg(
          `Đã lưu điểm thành công, nhưng tải lại danh sách thất bại (${reloadResult.error || "lỗi mạng"}).`
        );
      } else {
        setMsg("Đã lưu dữ liệu.");
      }
      return true;
    } catch {
      setSaveError(true);
      setRetryAction("save");
      setMsg("Chưa lưu được (không thể kết nối máy chủ).");
      return false;
    } finally {
      setSaving(false);
    }
  }

  useEffect(() => {
    if (!saveActionRef) return;
    saveActionRef.current = save;
    return () => {
      if (saveActionRef.current === save) {
        saveActionRef.current = null;
      }
    };
  });

  async function requestResubmit() {
    if (saving) return;
    if (!window.confirm("Yêu cầu học sinh nộp lại bài?")) return;
    setSaving(true);
    setSaveError(false);
    setRetryAction(null);
    setMsg("Đang gửi yêu cầu nộp lại...");
    try {
      const r = await fetch(`/api/submissions/${submission.id}/resubmit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ teacherComment: comment }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        setSaveError(true);
        setRetryAction("resubmit");
        setMsg(d.error ?? "Chưa gửi được yêu cầu nộp lại.");
        return;
      }
      const reloadResult = await onSaved?.();
      if (reloadResult && !reloadResult.ok) {
        setMsg(
          `Đã yêu cầu nộp lại bài, nhưng tải lại danh sách thất bại (${reloadResult.error || "lỗi mạng"}).`
        );
      } else {
        setMsg("Đã yêu cầu nộp lại bài.");
      }
    } catch {
      setSaveError(true);
      setRetryAction("resubmit");
      setMsg("Chưa gửi được yêu cầu nộp lại (lỗi kết nối mạng).");
    } finally {
      setSaving(false);
    }
  }

  if (!file) return <p className="text-sm text-slate-500">Bài nộp không có tệp.</p>;

  const live = drawing.current;
  const checkCount = allAnn.filter((a) => a.type === "CHECK").length;
  const crossCount = allAnn.filter((a) => a.type === "CROSS").length;

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
      <div>
        <div className="mb-2 flex flex-wrap items-center gap-2 text-sm">
          {files.map((f, i) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setIdx(i)}
              className={`rounded border px-2.5 py-1 ${
                i === idx
                  ? "border-blue-600 bg-blue-600 text-white"
                  : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              {i + 1}. {f.fileName.slice(0, 20)}
            </button>
          ))}
        </div>

        {isImage ? (
          <>
            <div className="mb-2 flex flex-wrap items-center gap-2 text-sm">
              <button
                type="button"
                onClick={() => setTool("MARK")}
                className={`rounded border px-2.5 py-1 ${
                  tool === "MARK"
                    ? "border-green-600 bg-green-600 text-white"
                    : "border-slate-300 bg-white hover:bg-slate-50"
                }`}
              >
                ✓/✗ Chấm
              </button>
              <button
                type="button"
                onClick={() => setTool("PATH")}
                className={`rounded border px-2.5 py-1 ${
                  tool === "PATH"
                    ? "border-rose-600 bg-rose-600 text-white"
                    : "border-slate-300 bg-white hover:bg-slate-50"
                }`}
              >
                Vẽ tay / Khoanh tròn
              </button>
              <button
                type="button"
                onClick={() => setTool("TEXT")}
                className={`rounded border px-2.5 py-1 ${
                  tool === "TEXT"
                    ? "border-blue-600 bg-blue-600 text-white"
                    : "border-slate-300 bg-white hover:bg-slate-50"
                }`}
              >
                Ghi chú
              </button>
              <button
                type="button"
                onClick={rotate}
                className="rounded border border-slate-300 bg-white px-2.5 py-1 hover:bg-slate-50"
              >
                Xoay ảnh
              </button>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))}
                className="rounded border border-slate-300 bg-white px-2 py-1 hover:bg-slate-50"
              >
                −
              </button>
              <span className="text-slate-700">{Math.round(zoom * 100)}%</span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(3, z + 0.25))}
                className="rounded border border-slate-300 bg-white px-2 py-1 hover:bg-slate-50"
              >
                +
              </button>
              <button
                type="button"
                onClick={() => setAnn((a) => a.slice(0, -1))}
                className="rounded border border-slate-300 bg-white px-2.5 py-1 hover:bg-slate-50"
              >
                Hoàn tác
              </button>
            </div>
            <p className="mb-1.5 text-xs text-slate-500">
              Chạm 1 lần: ✓ (đúng) · Chạm lại vào dấu: ✗ (sai) · Chạm lần 3: xóa.
            </p>

            <div className="max-h-[75vh] overflow-auto rounded-lg border border-slate-200 bg-slate-100 p-2">
              <div ref={outerRef} className="relative mx-auto" style={{ width: ow, height: oh }}>
                <div
                  className="absolute select-none touch-none"
                  style={{
                    width: dw,
                    height: dh,
                    left: (ow - dw) / 2,
                    top: (oh - dh) / 2,
                    transform: `rotate(${rot}deg)`,
                  }}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={fileUrl(file.storageKey)}
                    alt={file.fileName}
                    draggable={false}
                    onLoad={(e) =>
                      setNat({
                        w: e.currentTarget.naturalWidth,
                        h: e.currentTarget.naturalHeight,
                      })
                    }
                    style={{ width: dw, height: dh }}
                  />
                  <svg
                    className="absolute inset-0 cursor-crosshair"
                    width={dw}
                    height={dh}
                    viewBox="0 0 1 1"
                    preserveAspectRatio="none"
                    style={{ width: dw, height: dh }}
                    onPointerDown={onPointerDown}
                    onPointerMove={onPointerMove}
                    onPointerUp={onPointerUp}
                  />
                </div>
                <div
                  className="pointer-events-none absolute"
                  style={{
                    width: dw,
                    height: dh,
                    left: (ow - dw) / 2,
                    top: (oh - dh) / 2,
                    transform: `rotate(${rot}deg)`,
                  }}
                >
                  {[...(cur?.ann ?? []), ...(live ? [live] : [])].map((a) => {
                    if (a.type === "PATH") {
                      return (
                        <svg
                          key={a.id}
                          className="absolute inset-0"
                          width={dw}
                          height={dh}
                          viewBox={`0 0 ${dw} ${dh}`}
                        >
                          <polyline
                            fill="none"
                            stroke={a.color ?? "#e11d48"}
                            strokeWidth={a.strokeWidth ?? 3}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            points={(a.points ?? [])
                              .map((p) => `${p.x * dw},${p.y * dh}`)
                              .join(" ")}
                          />
                        </svg>
                      );
                    }
                    return (
                      <span
                        key={a.id}
                        className="absolute font-bold whitespace-nowrap"
                        style={{
                          left: a.x * dw,
                          top: a.y * dh,
                          transform: `translate(-50%,-50%) rotate(${-rot}deg)`,
                          fontSize: a.type === "TEXT" ? 16 : 28,
                          color:
                            a.type === "CHECK"
                              ? "#16a34a"
                              : a.type === "CROSS"
                                ? "#dc2626"
                                : a.color ?? "#1d4ed8",
                        }}
                      >
                        {a.type === "CHECK" ? "✓" : a.type === "CROSS" ? "✗" : a.text}
                      </span>
                    );
                  })}
                </div>
              </div>
            </div>

            {pendingText && (
              <div className="mt-2 space-y-2 rounded-lg border border-blue-200 bg-white p-3 text-sm dark:border-sky-400/30 dark:bg-slate-900">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-blue-700 dark:text-sky-300">
                  <span className="font-semibold">
                    Ghi chú cho tệp {pendingText.page}. {pendingText.fileName}
                  </span>
                  {pendingText.fileId !== file.id && (
                    <button
                      type="button"
                      onClick={() => {
                        const targetIdx = files.findIndex((f) => f.id === pendingText.fileId);
                        if (targetIdx >= 0) setIdx(targetIdx);
                      }}
                      className="underline"
                    >
                      Quay lại tệp {pendingText.page}
                    </button>
                  )}
                </div>
                <input
                  autoFocus
                  value={textVal}
                  onChange={(e) => setTextVal(e.target.value)}
                  placeholder="Nhập nhận xét tại vị trí đã chọn..."
                  className="w-full rounded border border-slate-300 px-2.5 py-1.5"
                />
                {templates.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {templates.map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setTextVal(t)}
                        className="rounded border border-slate-300 px-2 py-0.5 text-xs hover:bg-slate-50"
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                )}
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={commitText}
                    className="rounded bg-blue-600 px-3 py-1 text-white hover:bg-blue-700"
                  >
                    Thêm vào ảnh {pendingText.page}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPendingText(null);
                      setTextVal("");
                    }}
                    className="rounded border border-slate-300 px-3 py-1 hover:bg-slate-50"
                  >
                    Hủy
                  </button>
                </div>
              </div>
            )}
          </>
        ) : (
          <>
            <FileViewer
              storageKey={file.storageKey}
              fileName={file.fileName}
              mimeType={file.mimeType}
            />
            {pendingText && (
              <div className="mt-2 space-y-2 rounded-lg border border-blue-200 bg-white p-3 text-sm dark:border-sky-400/30 dark:bg-slate-900">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-blue-700 dark:text-sky-300">
                  <span className="font-semibold">
                    Ghi chú cho tệp {pendingText.page}. {pendingText.fileName}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const targetIdx = files.findIndex((f) => f.id === pendingText.fileId);
                      if (targetIdx >= 0) setIdx(targetIdx);
                    }}
                    className="underline"
                  >
                    Quay lại tệp {pendingText.page}
                  </button>
                </div>
                <input
                  value={textVal}
                  onChange={(e) => setTextVal(e.target.value)}
                  placeholder="Nhập nhận xét tại vị trí đã chọn..."
                  className="w-full rounded border border-slate-300 px-2.5 py-1.5"
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={commitText}
                    className="rounded bg-blue-600 px-3 py-1 text-white hover:bg-blue-700"
                  >
                    Thêm vào ảnh {pendingText.page}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPendingText(null);
                      setTextVal("");
                    }}
                    className="rounded border border-slate-300 px-3 py-1 hover:bg-slate-50"
                  >
                    Hủy
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      <aside className="space-y-3 rounded-lg border border-slate-200 bg-white p-4 text-sm">
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
          <p className="text-slate-600">
            Đã đánh dấu: <span className="font-semibold text-green-700">{checkCount} ✓</span> ·{" "}
            <span className="font-semibold text-red-600">{crossCount} ✗</span>
          </p>
          <p className="mt-1">
            Gợi ý điểm: <b>{suggested === null ? "—" : suggested}</b> / {maxScore}
          </p>
          {suggested !== null && (
            <button
              type="button"
              onClick={() => setScore(String(suggested))}
              className="mt-2 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium hover:bg-slate-100"
            >
              Dùng điểm gợi ý
            </button>
          )}
        </div>

        <label className="block">
          <span className="font-medium text-slate-700">Điểm (tối đa {maxScore})</span>
          <input
            type="number"
            min={0}
            max={maxScore}
            step="0.25"
            value={score}
            onChange={(e) => setScore(e.target.value)}
            className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5"
          />
        </label>

        <label className="block">
          <span className="font-medium text-slate-700">Lời phê</span>
          <textarea
            rows={4}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="Nhập nhận xét của giáo viên..."
            className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5"
          />
        </label>

        {templates.length > 0 && (
          <div>
            <p className="mb-1 text-xs font-medium text-slate-500">Kho nhận xét</p>
            <div className="flex flex-wrap gap-1">
              {templates.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setComment((c) => (c ? `${c}\n${t}` : t))}
                  className="rounded border border-slate-300 px-2 py-0.5 text-xs hover:bg-slate-50"
                >
                  {t}
                </button>
              ))}
            </div>
          </div>
        )}

        <label className="block">
          <span className="font-medium text-slate-700">Tệp nhận xét (tùy chọn)</span>
          <input
            type="file"
            onChange={(e) => {
              void uploadFeedback(e.target.files?.[0]);
              e.target.value = "";
            }}
            className="mt-1 block w-full text-xs text-slate-600"
          />
        </label>
        {uploadingFeedback && pendingFeedbackFile && (
          <div className="flex items-center justify-between gap-2 rounded bg-blue-50 px-2.5 py-1.5 text-xs text-blue-700 dark:bg-blue-950/40 dark:text-sky-300">
            <span className="truncate">Đang tải: {pendingFeedbackFile.name}...</span>
            <button
              type="button"
              onClick={() => {
                uploadSeqRef.current += 1;
                activeUploadPromiseRef.current = null;
                setUploadingFeedback(false);
                setPendingFeedbackFile(null);
                setFeedbackUploadError("");
              }}
              className="shrink-0 font-medium underline"
            >
              Hủy
            </button>
          </div>
        )}
        {feedbackUploadError && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded bg-red-50 px-2.5 py-1.5 text-xs text-red-700 dark:bg-red-950/40 dark:text-red-300">
            <span>{feedbackUploadError}</span>
            <div className="flex items-center gap-2">
              {pendingFeedbackFile && (
                <button
                  type="button"
                  onClick={() => void uploadFeedback(pendingFeedbackFile)}
                  className="font-semibold underline"
                >
                  Thử lại
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setFeedbackUploadError("");
                  setPendingFeedbackFile(null);
                }}
                className="underline"
              >
                Bỏ
              </button>
            </div>
          </div>
        )}
        {feedbackKey && (
          <div className="flex items-center justify-between gap-2 rounded bg-slate-50 px-2 py-1 text-xs">
            <a
              href={fileUrl(feedbackKey)}
              target="_blank"
              rel="noreferrer"
              className="truncate text-blue-600 underline"
            >
              {feedbackKey}
            </a>
            <button
              type="button"
              onClick={() => setFeedbackKey("")}
              className="text-red-600 hover:underline"
            >
              Xóa
            </button>
          </div>
        )}

        {studentLabel && (
          <p className="rounded bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:bg-slate-800/70 dark:text-slate-200">
            Đang lưu cho: <strong>{studentLabel}</strong>
          </p>
        )}

        <div className="flex flex-wrap gap-2 pt-1">
          <button
            type="button"
            disabled={saving}
            onClick={() => void save()}
            className="flex-1 rounded bg-blue-600 px-3 py-2 font-medium text-white hover:bg-blue-700 disabled:opacity-60"
          >
            {saving
              ? uploadingFeedback
                ? "Đang chờ tệp..."
                : "Đang lưu..."
              : uploadingFeedback
                ? "Lưu sau khi tải xong"
                : "Lưu dữ liệu"}
          </button>
          <button
            type="button"
            disabled={saving || uploadingFeedback}
            onClick={() => void requestResubmit()}
            className="rounded border border-amber-500 px-3 py-2 font-medium text-amber-700 hover:bg-amber-50 disabled:opacity-60"
          >
            Yêu cầu nộp lại bài
          </button>
        </div>
        {msg && (
          <div
            role={saveError ? "alert" : undefined}
            className={`flex flex-wrap items-center justify-between gap-2 rounded px-2.5 py-1.5 text-xs ${
              saveError
                ? "border border-red-200 bg-red-50 text-red-700 dark:border-red-500/30 dark:bg-red-950/45 dark:text-red-300"
                : "bg-slate-100 text-slate-700 dark:bg-slate-800/70 dark:text-slate-200"
            }`}
          >
            <span>{msg}</span>
            {saveError && retryAction && (
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  if (retryAction === "resubmit") void requestResubmit();
                  else void save();
                }}
                className="shrink-0 font-semibold underline"
              >
                Thử lại
              </button>
            )}
          </div>
        )}
      </aside>
    </div>
  );
}
