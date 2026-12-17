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

  useEffect(() => {
    setRot(rotationDeg);
    setNat(null);
    setHtml(null);
    setError(null);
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
              `<div class="mb-4"><h4 class="font-semibold text-slate-800 mb-1">${escapeHtml(n)}</h4><div class="overflow-x-auto">${XLSX.utils.sheet_to_html(wb.Sheets[n])}</div></div>`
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
      <div className="rounded-lg border border-slate-200 bg-slate-50">
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-white px-3 py-2 text-sm">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.25, z - 0.25))}
            className="rounded border border-slate-300 px-2 py-0.5 hover:bg-slate-100"
          >
            −
          </button>
          <span className="min-w-[48px] text-center text-slate-700">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(3, z + 0.25))}
            className="rounded border border-slate-300 px-2 py-0.5 hover:bg-slate-100"
          >
            +
          </button>
          <button
            type="button"
            onClick={() => setRot((r) => (r + 90) % 360)}
            className="rounded border border-slate-300 px-2 py-0.5 hover:bg-slate-100"
          >
            Xoay ảnh
          </button>
          <span className="ml-auto truncate text-xs text-slate-500">{fileName}</span>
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
      <iframe
        src={url}
        title={fileName}
        className="h-[75vh] w-full rounded-lg border border-slate-200 bg-white"
      />
    );
  }

  if (isAudio) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-4">
        <p className="mb-2 text-sm font-medium text-slate-700">{fileName}</p>
        <audio controls src={url} className="w-full" />
      </div>
    );
  }

  if (isVideo) {
    return (
      <div className="rounded-lg border border-slate-200 bg-black p-2">
        <video controls src={url} className="max-h-[75vh] w-full rounded" />
      </div>
    );
  }

  if ((isDocx || isXlsx) && !error) {
    return html === null ? (
      <div className="rounded-lg border border-slate-200 bg-white p-6 text-sm text-slate-500">
        Đang tải bản xem trước {fileName}...
      </div>
    ) : (
      <div
        className="max-h-[75vh] overflow-auto rounded-lg border border-slate-200 bg-white p-4 text-sm text-slate-800 [&_table]:w-full [&_table]:border-collapse [&_td]:border [&_td]:border-slate-300 [&_td]:px-2 [&_td]:py-1 [&_th]:border [&_th]:border-slate-300 [&_th]:bg-slate-100 [&_th]:px-2 [&_th]:py-1"
        dangerouslySetInnerHTML={{ __html: html }}
      />
    );
  }

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4 text-sm">
      <p className="text-slate-600">
        {error ??
          (e === "doc"
            ? "Định dạng Word cũ (.doc) không hỗ trợ xem trực tiếp trên trình duyệt."
            : "Định dạng tệp này không hỗ trợ xem trực tiếp trên trình duyệt.")}
      </p>
      <a
        href={url}
        download={fileName}
        className="mt-2 inline-block font-medium text-blue-600 underline hover:text-blue-700"
      >
        Tải xuống {fileName}
      </a>
    </div>
  );
}
