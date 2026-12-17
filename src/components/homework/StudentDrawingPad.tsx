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
  const [files, setFiles] = useState<QueuedSubmissionFile[]>([]);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [showPad, setShowPad] = useState(false);
  const [bgKey, setBgKey] = useState<string | null>(null);
  const [color, setColor] = useState(PEN_COLORS[0]);
  const [lineWidth, setLineWidth] = useState(3);
  const [strokes, setStrokes] = useState<Stroke[]>([]);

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

  async function handleFileSelect(
    fileList: FileList | null,
    sourceType: "UPLOAD" | "CAMERA"
  ) {
    if (!fileList || fileList.length === 0) return;
    setError("");
    setUploading(true);
    try {
      const added: QueuedSubmissionFile[] = [];
      for (const f of Array.from(fileList)) {
        added.push(await uploadSingle(f, f.name, sourceType));
      }
      setFiles((prev) => [...prev, ...added]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lỗi tải tệp.");
    } finally {
      setUploading(false);
    }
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
    setUploading(true);
    try {
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/png")
      );
      if (!blob) throw new Error("Không thể xuất ảnh từ bảng vẽ.");
      const name = `bai-ve-${Date.now()}.png`;
      const uploaded = await uploadSingle(blob, name, "CANVAS");
      setFiles((prev) => [...prev, uploaded]);
      setShowPad(false);
      setStrokes([]);
      setBgKey(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lỗi lưu bảng vẽ.");
    } finally {
      setUploading(false);
    }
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
          onClick={() => {
            setBgKey(null);
            setStrokes([]);
            setShowPad((v) => !v);
          }}
          className="rounded-lg border border-blue-600 bg-blue-50 px-3.5 py-2 text-sm font-medium text-blue-700 hover:bg-blue-100"
        >
          {showPad ? "Đóng bảng vẽ" : "Vẽ bài làm trực tiếp"}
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
                onChange={(e) => setBgKey(e.target.value || null)}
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
              onClick={() => setStrokes([])}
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

      {files.length > 0 && (
        <ul className="space-y-2">
          {files.map((f, idx) => (
            <li
              key={`${f.storageKey}-${idx}`}
              className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
            >
              <div className="flex min-w-0 items-center gap-2">
                {f.mimeType.startsWith("image/") && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={fileUrl(f.storageKey)}
                    alt={f.fileName}
                    className="h-10 w-10 rounded border object-cover"
                  />
                )}
                <div className="min-w-0">
                  <p className="truncate font-medium text-slate-800">{f.fileName}</p>
                  <p className="text-xs text-slate-500">
                    {f.sourceType === "CAMERA"
                      ? "Ảnh chụp"
                      : f.sourceType === "CANVAS"
                        ? "Bảng vẽ"
                        : "Tệp tải lên"}{" "}
                    · {Math.max(1, Math.round(f.sizeBytes / 1024))} KB
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {f.mimeType.startsWith("image/") && (
                  <button
                    type="button"
                    onClick={() => {
                      setBgKey(f.storageKey);
                      setStrokes([]);
                      setShowPad(true);
                    }}
                    className="text-xs text-blue-600 hover:underline"
                  >
                    Vẽ lên ảnh
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setFiles((prev) => prev.filter((_, i) => i !== idx))}
                  className="text-xs text-red-600 hover:underline"
                >
                  Xóa
                </button>
              </div>
            </li>
          ))}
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
          setError("");
          try {
            await onSubmit(files);
            setFiles([]);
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
