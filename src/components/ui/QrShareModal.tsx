"use client";

import { useEffect, useId, useState } from "react";
import { createPortal } from "react-dom";
import QRCode from "qrcode";
import { Check, Copy, Download, QrCode, X } from "lucide-react";

interface QrShareModalProps {
  url: string;
  title: string;
  subtitle?: string;
  fileName?: string;
  triggerLabel?: string;
  triggerClassName?: string;
}

export function QrShareModal({
  url,
  title,
  subtitle,
  fileName = "azuta-qr.png",
  triggerLabel = "Mã QR",
  triggerClassName,
}: QrShareModalProps) {
  const headingId = useId();
  const [open, setOpen] = useState(false);
  const [resolvedUrl, setResolvedUrl] = useState("");
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [qrError, setQrError] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open || !url) return;
    const fullUrl =
      url.startsWith("http://") || url.startsWith("https://")
        ? url
        : typeof window !== "undefined"
          ? `${window.location.origin}${url.startsWith("/") ? "" : "/"}${url}`
          : url;
    setResolvedUrl(fullUrl);
    setQrError("");

    let active = true;
    QRCode.toDataURL(fullUrl, { width: 320, margin: 2 })
      .then((dataUrl) => {
        if (active) setQrDataUrl(dataUrl);
      })
      .catch(() => {
        if (active) setQrError("Không tạo được mã QR.");
      });

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);

    return () => {
      active = false;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, url]);

  async function handleCopy() {
    if (!resolvedUrl) return;
    try {
      await navigator.clipboard?.writeText(resolvedUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failures in restricted contexts
    }
  }

  return (
    <>
      <button
        type="button"
        disabled={!url}
        onClick={() => setOpen(true)}
        className={
          triggerClassName ??
          "inline-flex min-h-11 items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2 text-sm font-medium text-indigo-700 transition hover:bg-indigo-100 disabled:opacity-50 dark:border-indigo-400/30 dark:bg-indigo-500/15 dark:text-indigo-200 dark:hover:bg-indigo-500/25"
        }
      >
        <QrCode className="h-4 w-4 shrink-0" />
        <span>{triggerLabel}</span>
      </button>

      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={headingId}
            onClick={() => setOpen(false)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-md print:hidden dark:bg-slate-950/75"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-3xl border border-white/75 bg-white/95 p-6 shadow-2xl ring-1 ring-inset ring-white/60 backdrop-blur-xl dark:border-white/15 dark:bg-slate-900/95 dark:ring-white/10"
            >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2
                  id={headingId}
                  className="truncate text-lg font-bold text-slate-900 dark:text-white"
                >
                  {title}
                </h2>
                {subtitle && (
                  <p className="mt-0.5 text-xs font-medium text-slate-600 dark:text-slate-300">
                    {subtitle}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Đóng"
                className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-100 dark:border-white/15 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-5 flex flex-col items-center gap-4">
              {qrError ? (
                <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-950/45 dark:text-red-300">
                  {qrError}
                </p>
              ) : qrDataUrl ? (
                <div className="rounded-2xl bg-white p-4 shadow-md ring-1 ring-slate-200/80">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={qrDataUrl}
                    alt={`Mã QR ${title}`}
                    className="h-60 w-60 sm:h-64 sm:w-64"
                  />
                </div>
              ) : (
                <div className="flex h-64 w-64 items-center justify-center rounded-2xl border border-slate-200 bg-slate-50 text-sm text-slate-500 dark:border-white/12 dark:bg-slate-800 dark:text-slate-300">
                  Đang tạo mã QR...
                </div>
              )}

              {resolvedUrl && (
                <p className="w-full break-all rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-center font-mono text-xs text-slate-700 dark:border-white/12 dark:bg-slate-950/70 dark:text-slate-200">
                  {resolvedUrl}
                </p>
              )}

              <div className="flex w-full flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => void handleCopy()}
                  className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-white/15 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
                >
                  {copied ? (
                    <>
                      <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                      <span>Đã sao chép</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-4 w-4" />
                      <span>Sao chép link</span>
                    </>
                  )}
                </button>

                {qrDataUrl && (
                  <a
                    href={qrDataUrl}
                    download={fileName}
                    className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-blue-700 dark:bg-sky-600 dark:hover:bg-sky-500"
                  >
                    <Download className="h-4 w-4" />
                    <span>Tải ảnh QR</span>
                  </a>
                )}
              </div>
            </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
