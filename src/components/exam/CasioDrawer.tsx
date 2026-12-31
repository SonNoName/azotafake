"use client";

import { useEffect, useState } from "react";
import { Calculator, X } from "lucide-react";

export interface CasioDrawerProps {
  open: boolean;
  onClose: () => void;
}

export function CasioDrawer({ open, onClose }: CasioDrawerProps) {
  const [hasOpened, setHasOpened] = useState(open);

  useEffect(() => {
    if (open) {
      setHasOpened(true);
    }
  }, [open]);

  if (!hasOpened) return null;

  return (
    <aside
      data-casio-drawer="true"
      aria-label="Máy tính Casio fx-880BTG"
      aria-hidden={!open}
      className={
        open
          ? "fixed bottom-3 left-3 right-3 z-40 mx-auto flex h-[640px] max-h-[82vh] w-auto max-w-[390px] flex-col overflow-hidden rounded-2xl border border-white/70 bg-white/85 shadow-2xl shadow-slate-900/20 ring-1 ring-inset ring-white/50 backdrop-blur-xl sm:bottom-4 sm:left-auto sm:right-4 sm:mx-0 sm:w-[390px] dark:border-white/15 dark:bg-slate-900/90 dark:shadow-black/60 dark:ring-white/10 print:hidden"
          : "hidden print:hidden"
      }
    >
      <div className="flex items-center justify-between border-b border-slate-200/80 bg-white/70 px-3 py-2 dark:border-white/10 dark:bg-slate-900/75">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-slate-100">
          <Calculator className="h-4 w-4 text-blue-600 dark:text-sky-400" />
          <span>Casio fx-880BTG</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Đóng máy tính Casio"
          title="Đóng"
          className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border border-slate-200/80 bg-white/80 text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 dark:border-white/12 dark:bg-slate-800/80 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      <iframe
        src="/casio/fx-880BTG.html"
        title="Máy tính Casio fx-880BTG"
        data-casio-iframe="true"
        sandbox="allow-scripts allow-same-origin allow-downloads"
        className="h-full w-full flex-1 border-0 bg-[#e8e9e8]"
      />
    </aside>
  );
}

export default CasioDrawer;
