"use client";

import { useEffect, useState } from "react";
import type { AnnotationItem } from "@/lib/homework-grading";

export interface FileViewerProps {
  storageKey: string;
  fileName: string;
  mimeType: string;
  rotationDeg?: number;
  annotations?: AnnotationItem[] | null;
}

export function fileUrl(key: string) {
  return `/api/files/${key.split("/").map(encodeURIComponent).join("/")}`;
}

function ext(name: string) {
  const i = name.lastIndexOf(".");
  return i >= 0 ? name.slice(i + 1).toLowerCase() : "";
}

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

const IMAGE_EXTS = new Set(["jpg", "jpeg", "png", "webp", "gif"]);
const AUDIO_EXTS = new Set(["mp3", "wav", "m4a", "ogg"]);
const VIDEO_EXTS = new Set(["mp4", "webm", "mov"]);

export default function FileViewer({
  storageKey,
  fileName,
  mimeType,
  rotationDeg = 0,
  annotations,
}: FileViewerProps) {
  const url = fileUrl(storageKey);
  const e = ext(fileName);
  const [zoom, setZoom] = useState(1);
  const [rot, setRot] = useState(rotationDeg);
  const [nat, setNat] = useState<{ w: number; h: number } | null>(null);
  const [html, setHtml] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    setZoom(1);
    setRot(rotationDeg);
    setNat(null);
    setHtml(null);
    setError(null);
    setLoadError(false);
  }, [storageKey, rotationDeg]);

  const isImage = mimeType.startsWith("image/") || IMAGE_EXTS.has(e);
  const isPdf = mimeType === "application/pdf" || e === "pdf";
  const isDocx = e === "docx";
  const isXlsx = e === "xlsx" || e === "xls";
  const isAudio = mimeType.startsWith("audio/") || AUDIO_EXTS.has(e);
  const isVideo = mimeType.startsWith("video/") || VIDEO_EXTS.has(e);

  useEffect(() => {
    if (!isDocx && !isXlsx) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(url);
        if (!res.ok) throw new Error("fetch failed");
        const buf = await res.arrayBuffer();
        if (isDocx) {
          const mammoth = await import("mammoth");
          const r = await mammoth.convertToHtml({ arrayBuffer: buf });
          if (!cancelled) setHtml(r.value);
        } else {
          const XLSX = await import("xlsx");
          const wb = XLSX.read(buf, { type: "array" });
          const out = wb.SheetNames.map(
            (n) =>
              `<div class="mb-4"><h4 class="font-semibold mb-1">${escapeHtml(n)}</h4><div class="overflow-x-auto">${XLSX.utils.sheet_to_html(wb.Sheets[n])}</div></div>`
          ).join("");
          if (!cancelled) setHtml(out);
        }
      } catch {
        if (!cancelled) setError("Không thể hiển thị tệp này trực tiếp.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [url, isDocx, isXlsx]);

  const renderDownloadFallback = (message: string) => (
    <div className="rounded-lg border border-slate-200 bg-white p-4 text-sm dark:border-slate-700 dark:bg-slate-900/70">
      <p className="text-slate-600 dark:text-slate-300">{message}</p>
      <a
        href={url}
        download={fileName}
        className="mt-3 inline-flex min-h-11 items-center rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2 font-medium text-blue-600 hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-800 dark:text-sky-400 dark:hover:bg-slate-700"
      >
        Tải xuống {fileName}
      </a>
    </div>
  );

  if (loadError) {
    return renderDownloadFallback(
      "Không thể tải bản xem trước của tệp này. Bạn có thể tải tệp xuống để xem."
    );
  }

  if (isImage) {
    const baseW = 680;
    const dw = baseW * zoom;
    const dh = nat ? (dw * nat.h) / nat.w : dw;
    const normalizedRot = ((rot % 360) + 360) % 360;
    const swap = normalizedRot === 90 || normalizedRot === 270;
    const ow = swap ? dh : dw;
    const oh = swap ? dw : dh;
    const anns = Array.isArray(annotations) ? annotations : [];

    return (
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-950/70">
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900/90">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.25, z - 0.25))}
            aria-label="Thu nhỏ"
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded border border-slate-300 px-2.5 py-1 text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            −
          </button>
          <span className="min-w-[48px] text-center text-slate-700 dark:text-slate-200">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(3, z + 0.25))}
            aria-label="Phóng to"
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded border border-slate-300 px-2.5 py-1 text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            +
          </button>
          <button
            type="button"
            onClick={() => setRot((r) => (r + 90) % 360)}
            className="inline-flex min-h-11 items-center rounded border border-slate-300 px-3 py-1 text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            Xoay ảnh
          </button>
          <a
            href={url}
            download={fileName}
            className="inline-flex min-h-11 items-center rounded border border-slate-300 px-3 py-1 text-xs font-medium text-blue-600 hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-800 dark:text-sky-400 dark:hover:bg-slate-700"
          >
            Tải xuống
          </a>
          <span className="ml-auto truncate text-xs text-slate-500 dark:text-slate-400">{fileName}</span>
        </div>
        <div className="max-h-[75vh] overflow-auto p-3">
          {anns.length > 0 ? (
            <div className="relative mx-auto" style={{ width: ow, height: oh }}>
              <div
                className="absolute"
                style={{
                  width: dw,
                  height: dh,
                  left: (ow - dw) / 2,
                  top: (oh - dh) / 2,
                  transform: `rotate(${normalizedRot}deg)`,
                }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={url}
                  alt={fileName}
                  onError={() => setLoadError(true)}
                  onLoad={(ev) =>
                    setNat({
                      w: ev.currentTarget.naturalWidth,
                      h: ev.currentTarget.naturalHeight,
                    })
                  }
                  style={{ width: dw, height: dh }}
                />
                <div className="pointer-events-none absolute inset-0">
                  {anns.map((a) => {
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
                          transform: `translate(-50%,-50%) rotate(${-normalizedRot}deg)`,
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
          ) : (
            <div className="flex justify-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={url}
                alt={fileName}
                onError={() => setLoadError(true)}
                style={{
                  width: `${zoom * 100}%`,
                  maxWidth: "none",
                  transform: `rotate(${normalizedRot}deg)`,
                  transformOrigin: "center",
                }}
              />
            </div>
          )}
        </div>
      </div>
    );
  }

  if (isPdf) {
    return (
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900/70">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800/80">
          <span className="truncate font-medium text-slate-700 dark:text-slate-200">{fileName}</span>
          <a
            href={url}
            download={fileName}
            className="inline-flex min-h-11 items-center font-semibold text-blue-600 underline hover:text-blue-700 dark:text-sky-400"
          >
            Tải xuống PDF
          </a>
        </div>
        <iframe
          src={url}
          title={fileName}
          className="h-[75vh] w-full bg-white"
        />
      </div>
    );
  }

  if (isAudio) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900/70">
        <p className="mb-2 text-sm font-medium text-slate-700 dark:text-slate-200">{fileName}</p>
        <audio controls src={url} onError={() => setLoadError(true)} className="w-full" />
      </div>
    );
  }

  if (isVideo) {
    return (
      <div className="rounded-lg border border-slate-200 bg-black p-2 dark:border-slate-700">
        <video controls src={url} onError={() => setLoadError(true)} className="max-h-[75vh] w-full rounded" />
      </div>
    );
  }

  if ((isDocx || isXlsx) && !error) {
    return html === null ? (
      <div className="rounded-lg border border-slate-200 bg-white p-6 text-sm text-slate-500 dark:border-slate-700 dark:bg-slate-900/70 dark:text-slate-400">
        Đang tải bản xem trước {fileName}...
      </div>
    ) : (
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900/70">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800/80">
          <span className="truncate font-medium text-slate-700 dark:text-slate-200">{fileName}</span>
          <a
            href={url}
            download={fileName}
            className="inline-flex min-h-11 items-center font-semibold text-blue-600 underline hover:text-blue-700 dark:text-sky-400"
          >
            Tải xuống {fileName}
          </a>
        </div>
        <div
          className="max-h-[75vh] overflow-auto p-4 text-sm text-slate-800 dark:text-slate-200 [&_table]:w-full [&_table]:border-collapse [&_td]:border [&_td]:border-slate-300 [&_td]:px-2 [&_td]:py-1 dark:[&_td]:border-slate-700 [&_th]:border [&_th]:border-slate-300 [&_th]:bg-slate-100 [&_th]:px-2 [&_th]:py-1 dark:[&_th]:border-slate-700 dark:[&_th]:bg-slate-800"
          dangerouslySetInnerHTML={{ __html: html }}
        />
      </div>
    );
  }

  return renderDownloadFallback(
    error ??
      (e === "doc"
        ? "Định dạng Word cũ (.doc) không hỗ trợ xem trực tiếp trên trình duyệt."
        : "Định dạng tệp này không hỗ trợ xem trực tiếp trên trình duyệt.")
  );
}
