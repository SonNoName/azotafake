"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { ShieldCheck } from "lucide-react";

const STORAGE_KEY = "azuta_internal_notice_v1";

export function InternalNoticeModal() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  const isExamRoute = Boolean(pathname?.startsWith("/thi/"));

  useEffect(() => {
    if (isExamRoute) {
      setOpen(false);
      return;
    }
    try {
      if (localStorage.getItem(STORAGE_KEY) !== "1") {
        setOpen(true);
      }
    } catch {
      setOpen(true);
    }
  }, [isExamRoute]);

  function handleAccept() {
    try {
      localStorage.setItem(STORAGE_KEY, "1");
    } catch {
      // Ignore storage errors in restricted contexts
    }
    setOpen(false);
  }

  if (!open || isExamRoute) {
    return null;
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="internal-notice-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-md print:hidden dark:bg-slate-950/75"
    >
      <div className="w-full max-w-lg rounded-3xl border border-white/75 bg-white/90 p-6 shadow-2xl ring-1 ring-inset ring-white/60 backdrop-blur-xl sm:p-7 dark:border-white/15 dark:bg-slate-900/90 dark:ring-white/10">
        <div className="flex items-start gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-600/15 to-indigo-500/20 text-blue-600 ring-1 ring-inset ring-white/60 dark:from-sky-400/20 dark:to-indigo-500/20 dark:text-sky-300 dark:ring-white/10">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1 space-y-2">
            <h2
              id="internal-notice-title"
              className="text-lg font-bold tracking-tight text-slate-900 dark:text-white"
            >
              Thông báo lưu hành nội bộ
            </h2>
            <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-200">
              Azuta là web <strong>miễn phí</strong>, <strong>lưu hành nội bộ</strong> trong
              trường THPT Chuyên Nguyễn Đình Chiểu (THK10 &amp; Đội tuyển Tin 26–27),{" "}
              <strong>không có mục đích thương mại</strong>, không thu phí và không quảng cáo.
              Mọi tên gọi, logo và tài liệu đề thi thuộc bản quyền của chủ sở hữu tương ứng;
              nếu có vấn đề bản quyền vui lòng liên hệ để gỡ bỏ ngay.
            </p>
          </div>
        </div>

        <div className="mt-6 flex justify-end">
          <button
            type="button"
            onClick={handleAccept}
            className="inline-flex min-h-[44px] items-center justify-center rounded-2xl bg-gradient-to-r from-blue-600 to-indigo-600 px-6 py-2.5 text-sm font-semibold text-white shadow-sm shadow-blue-600/25 transition hover:brightness-110 focus:ring-2 focus:ring-blue-500/40 focus:outline-none"
          >
            Tôi đã hiểu
          </button>
        </div>
      </div>
    </div>
  );
}
