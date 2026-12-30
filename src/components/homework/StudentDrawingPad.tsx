"use client";

import { useEffect, useRef, useState } from "react";
import { fileUrl } from "@/components/viewer/FileViewer";

export interface QueuedSubmissionFile {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  storageKey: string;
  sourceType: "UPLOAD" | "CAMERA" | "CANVAS";
}

interface Stroke {
  color: string;
  width: number;
  points: Array<{ x: number; y: number }>;
}

interface SubmissionQueueItem {
  localId: string;
  rawFile?: File | Blob;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  sourceType: QueuedSubmissionFile["sourceType"];
  status: "uploading" | "success" | "error";
  error?: string;
  uploaded?: QueuedSubmissionFile;
}

const PEN_COLORS = ["#1e293b", "#dc2626", "#2563eb", "#16a34a"];

export default function StudentDrawingPad({
  onSubmit,
  submitting = false,
  submitLabel = "Nộp bài",
}: {
  onSubmit: (files: QueuedSubmissionFile[]) => Promise<void>;
  submitting?: boolean;
  submitLabel?: string;
}) {
  const [queue, setQueue] = useState<SubmissionQueueItem[]>([]);
  const [savingCanvas, setSavingCanvas] = useState(false);
  const [error, setError] = useState("");
  const [showPad, setShowPad] = useState(false);
  const [bgKey, setBgKey] = useState<string | null>(null);
  const [color, setColor] = useState(PEN_COLORS[0]);
  const [lineWidth, setLineWidth] = useState(3);
  const [strokes, setStrokes] = useState<Stroke[]>([]);

  const files = queue
    .filter((item) => item.status === "success" && item.uploaded)
    .map((item) => item.uploaded!);
  const uploading = savingCanvas || queue.some((item) => item.status === "uploading");
  const failedItems = queue.filter((item) => item.status === "error");

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const bgImageRef = useRef<HTMLImageElement | null>(null);
  const activeStroke = useRef<Stroke | null>(null);

  function redrawCanvas(list: Stroke[]) {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const bg = bgImageRef.current;
    if (bg) {
      const scale = Math.min(canvas.width / bg.naturalWidth, canvas.height / bg.naturalHeight);
      const w = bg.naturalWidth * scale;
      const h = bg.naturalHeight * scale;
      ctx.drawImage(bg, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
    }

    for (const s of list) {
      if (s.points.length < 2) continue;
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.width;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(s.points[0].x, s.points[0].y);
      for (let i = 1; i < s.points.length; i++) {
        ctx.lineTo(s.points[i].x, s.points[i].y);
      }
      ctx.stroke();
    }
  }

  useEffect(() => {
    if (!showPad) return;
    if (!bgKey) {
      bgImageRef.current = null;
      redrawCanvas(strokes);
      return;
    }
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      bgImageRef.current = img;
      redrawCanvas(strokes);
    };
    img.src = fileUrl(bgKey);
  }, [showPad, bgKey, strokes]);

  async function uploadSingle(
    file: File | Blob,
    fileName: string,
    sourceType: QueuedSubmissionFile["sourceType"]
  ) {
    const fd = new FormData();
    fd.append("file", file, fileName);
    fd.append("folder", "submissions");
    const res = await fetch("/api/files/upload", { method: "POST", body: fd });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `Không thể tải tệp ${fileName}.`);
    }
    return {
      fileName: data.fileName || fileName,
      mimeType: data.mimeType || "application/octet-stream",
      sizeBytes: Number(data.sizeBytes || file.size),
      storageKey: data.storageKey as string,
      sourceType,
    } satisfies QueuedSubmissionFile;
  }

  async function uploadQueueItem(
    localId: string,
    file: File | Blob,
    fileName: string,
    sourceType: QueuedSubmissionFile["sourceType"]
  ) {
    try {
      const uploaded = await uploadSingle(file, fileName, sourceType);
      setQueue((prev) =>
        prev.map((item) =>
          item.localId === localId
            ? {
                ...item,
                status: "success",
                error: undefined,
                mimeType: uploaded.mimeType,
                sizeBytes: uploaded.sizeBytes,
                uploaded,
              }
            : item
        )
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : `Lỗi tải tệp ${fileName}.`;
      setQueue((prev) =>
        prev.map((item) =>
          item.localId === localId
            ? { ...item, status: "error", error: msg }
            : item
        )
      );
    }
  }

  async function handleFileSelect(
    fileList: FileList | null,
    sourceType: "UPLOAD" | "CAMERA"
  ) {
    if (!fileList || fileList.length === 0) return;
    setError("");
    const newItems: SubmissionQueueItem[] = Array.from(fileList).map((f, idx) => ({
      localId: `sub-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      rawFile: f,
      fileName: f.name,
      mimeType: f.type || "application/octet-stream",
      sizeBytes: f.size,
      sourceType,
      status: "uploading",
    }));
    setQueue((prev) => [...prev, ...newItems]);
    for (const item of newItems) {
      if (item.rawFile) {
        await uploadQueueItem(item.localId, item.rawFile, item.fileName, sourceType);
      }
    }
  }

  function retryQueueItem(localId: string) {
    const target = queue.find((item) => item.localId === localId);
    if (!target || !target.rawFile || target.status === "uploading") return;
    setQueue((prev) =>
      prev.map((item) =>
        item.localId === localId
          ? { ...item, status: "uploading", error: undefined }
          : item
      )
    );
    void uploadQueueItem(localId, target.rawFile, target.fileName, target.sourceType);
  }

  function canvasPoint(e: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) * canvas.width) / rect.width,
      y: ((e.clientY - rect.top) * canvas.height) / rect.height,
    };
  }

  function onPointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const pt = canvasPoint(e);
    activeStroke.current = { color, width: lineWidth, points: [pt] };
  }

  function onPointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!activeStroke.current) return;
    activeStroke.current.points.push(canvasPoint(e));
    redrawCanvas([...strokes, activeStroke.current]);
  }

  function onPointerUp() {
    if (!activeStroke.current) return;
    const finished = activeStroke.current;
    activeStroke.current = null;
    if (finished.points.length > 1) {
      const next = [...strokes, finished];
      setStrokes(next);
      redrawCanvas(next);
    }
  }

  async function exportCanvasToSubmission() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    setError("");
    setSavingCanvas(true);
    try {
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/png")
      );
      if (!blob) throw new Error("Không thể xuất ảnh từ bảng vẽ.");
      const name = `bai-ve-${Date.now()}.png`;
      const uploaded = await uploadSingle(blob, name, "CANVAS");
      setQueue((prev) => [
        ...prev,
        {
          localId: `canvas-${Date.now()}`,
          fileName: uploaded.fileName,
          mimeType: uploaded.mimeType,
          sizeBytes: uploaded.sizeBytes,
          sourceType: "CANVAS",
          status: "success",
          uploaded,
        },
      ]);
      setShowPad(false);
      setStrokes([]);
      setBgKey(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lỗi lưu bảng vẽ.");
    } finally {
      setSavingCanvas(false);
    }
  }

  function changeBgWithConfirm(nextBgKey: string | null) {
    if (nextBgKey === bgKey) {
      setShowPad(true);
      return;
    }
    if (strokes.length > 0) {
      const ok = window.confirm(
        "Đổi ảnh nền bảng vẽ? Nhấn OK để đổi ảnh nền và xóa nét vẽ cũ, hoặc Hủy để giữ bản vẽ hiện tại."
      );
      if (!ok) return;
      setStrokes([]);
    }
    setBgKey(nextBgKey);
    setShowPad(true);
  }

  const imageCandidates = files.filter((f) => f.mimeType.startsWith("image/"));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <label className="cursor-pointer rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
          Chọn tệp bài làm
          <input
            type="file"
            multiple
            className="hidden"
            onChange={(e) => {
              handleFileSelect(e.target.files, "UPLOAD");
              e.target.value = "";
            }}
          />
        </label>

        <label className="cursor-pointer rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
          Chụp ảnh
          <input
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => {
              handleFileSelect(e.target.files, "CAMERA");
              e.target.value = "";
            }}
          />
        </label>

        <button
          type="button"
          onClick={() => setShowPad((v) => !v)}
          className="rounded-lg border border-blue-600 bg-blue-50 px-3.5 py-2 text-sm font-medium text-blue-700 hover:bg-blue-100"
        >
          {showPad
            ? "Đóng bảng vẽ"
            : strokes.length > 0
              ? `Vẽ bài làm trực tiếp (còn ${strokes.length} nét chưa lưu)`
              : "Vẽ bài làm trực tiếp"}
        </button>
      </div>

      {showPad && (
        <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-medium text-slate-600">Màu bút:</span>
            {PEN_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setColor(c)}
                aria-label={`Chọn màu ${c}`}
                className={`h-6 w-6 rounded-full border-2 ${
                  color === c ? "border-slate-900 scale-110" : "border-white"
                }`}
                style={{ backgroundColor: c }}
              />
            ))}
            <label className="ml-2 flex items-center gap-1 text-slate-600">
              Cỡ nét
              <input
                type="range"
                min={2}
                max={10}
                value={lineWidth}
                onChange={(e) => setLineWidth(Number(e.target.value))}
              />
            </label>
            {imageCandidates.length > 0 && (
              <select
                value={bgKey ?? ""}
                onChange={(e) => changeBgWithConfirm(e.target.value || null)}
                className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
              >
                <option value="">Giấy trắng</option>
                {imageCandidates.map((img) => (
                  <option key={img.storageKey} value={img.storageKey}>
                    Vẽ trên: {img.fileName}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={() => setStrokes((s) => s.slice(0, -1))}
              className="rounded border border-slate-300 bg-white px-2 py-1 hover:bg-slate-100"
            >
              Hoàn tác
            </button>
            <button
              type="button"
              onClick={() => {
                if (strokes.length === 0 && !bgKey) return;
                if (window.confirm("Xóa toàn bộ nét vẽ hiện tại?")) {
                  setStrokes([]);
                }
              }}
              className="rounded border border-slate-300 bg-white px-2 py-1 hover:bg-slate-100"
            >
              Xóa hết
            </button>
          </div>

          <canvas
            ref={canvasRef}
            width={900}
            height={600}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            className="w-full touch-none rounded-lg border border-slate-300 bg-white cursor-crosshair"
          />

          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={uploading}
              onClick={exportCanvasToSubmission}
              className="rounded-lg bg-blue-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60"
            >
              {uploading ? "Đang lưu ảnh..." : "Lưu bản vẽ vào bài nộp"}
            </button>
          </div>
        </div>
      )}

      {uploading && <p className="text-xs text-slate-500">Đang tải tệp lên...</p>}

      {queue.length > 0 && (
        <ul className="space-y-2">
          {queue.map((item) => {
            const f = item.uploaded;
            return (
              <li
                key={item.localId}
                className={`flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-sm ${
                  item.status === "error"
                    ? "border-red-200 bg-red-50/70"
                    : "border-slate-200 bg-white"
                }`}
              >
                <div className="flex min-w-0 items-center gap-2">
                  {f && f.mimeType.startsWith("image/") && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={fileUrl(f.storageKey)}
                      alt={f.fileName}
                      className="h-10 w-10 rounded border object-cover"
                    />
                  )}
                  <div className="min-w-0">
                    <p className="truncate font-medium text-slate-800">{item.fileName}</p>
                    <p className="text-xs text-slate-500">
                      {item.sourceType === "CAMERA"
                        ? "Ảnh chụp"
                        : item.sourceType === "CANVAS"
                          ? "Bảng vẽ"
                          : "Tệp tải lên"}{" "}
                      · {Math.max(1, Math.round(item.sizeBytes / 1024))} KB
                    </p>
                    {item.status === "uploading" && (
                      <p className="text-xs text-blue-600">Đang tải lên...</p>
                    )}
                    {item.status === "error" && (
                      <p className="text-xs text-red-700">
                        {item.error || "Tải tệp thất bại"}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {f && f.mimeType.startsWith("image/") && (
                    <button
                      type="button"
                      onClick={() => changeBgWithConfirm(f.storageKey)}
                      className="text-xs text-blue-600 hover:underline"
                    >
                      Vẽ lên ảnh
                    </button>
                  )}
                  {item.status === "error" && item.rawFile && (
                    <button
                      type="button"
                      onClick={() => retryQueueItem(item.localId)}
                      className="text-xs font-semibold text-blue-600 hover:underline"
                    >
                      Thử lại
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      setQueue((prev) => prev.filter((q) => q.localId !== item.localId))
                    }
                    className="text-xs text-red-600 hover:underline"
                  >
                    Xóa
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {error && (
        <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </div>
      )}

      <button
        type="button"
        disabled={submitting || uploading || files.length === 0}
        onClick={async () => {
          if (failedItems.length > 0) {
            const ok = window.confirm(
              `Có ${failedItems.length} tệp tải lỗi chưa đính kèm. Tiếp tục nộp ${files.length} tệp đã tải thành công?`
            );
            if (!ok) return;
          }
          if (strokes.length > 0) {
            const ok = window.confirm(
              "Bạn đang có bản vẽ chưa bấm 'Lưu bản vẽ vào bài nộp'. Bấm OK để nộp các tệp đã đính kèm (không gồm bản vẽ chưa lưu), hoặc Hủy để lưu bản vẽ trước."
            );
            if (!ok) return;
          }
          setError("");
          try {
            await onSubmit(files);
            setQueue([]);
            setStrokes([]);
            setBgKey(null);
            setShowPad(false);
          } catch (err) {
            setError(err instanceof Error ? err.message : "Không thể nộp bài.");
          }
        }}
        className="w-full rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {submitting ? "Đang nộp bài..." : submitLabel}
      </button>
    </div>
  );
}
