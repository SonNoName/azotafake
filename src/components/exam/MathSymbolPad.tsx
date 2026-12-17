"use client";

import { Delete, Eraser, X } from "lucide-react";

export interface MathSymbolPadProps {
  onInsert: (symbol: string) => void;
  onBackspace: () => void;
  onClear: () => void;
  onClose?: () => void;
}

const NUMPAD_KEYS = ["7", "8", "9", "4", "5", "6", "1", "2", "3", "-", "0", ",", ".", "/"];

const SYMBOL_GROUPS: Array<{ label: string; symbols: string[] }> = [
  {
    label: "Dấu & phép toán",
    symbols: ["+", "×", "÷", "^", "√", "±", "=", "≠", "<", ">", "≤", "≥", "≈"],
  },
  {
    label: "Ký hiệu & hằng số",
    symbols: ["(", ")", "%", "°", "π", "∞", "²", "³"],
  },
  {
    label: "Tập hợp & hình học",
    symbols: ["∈", "∉", "⊂", "∪", "∩", "∅", "∀", "∃", "⇒", "⇔", "∠", "△", "⊥", "∥", "α", "β", "Δ"],
  },
];

export default function MathSymbolPad({
  onInsert,
  onBackspace,
  onClear,
  onClose,
}: MathSymbolPadProps) {
  return (
    <div className="mt-2.5 rounded-xl border border-slate-200 bg-white p-3 shadow-sm dark:border-slate-700 dark:bg-slate-900">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2 dark:border-slate-800">
        <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
          Bảng ký hiệu toán học chuẩn
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={onBackspace}
            title="Xóa 1 ký tự"
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <Delete className="h-3.5 w-3.5" />
            <span>⌫</span>
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={onClear}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50 dark:border-slate-700 dark:bg-slate-800 dark:text-rose-400 dark:hover:bg-slate-700"
          >
            <Eraser className="h-3.5 w-3.5" />
            <span>Xóa hết</span>
          </button>
          {onClose && (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={onClose}
              aria-label="Đóng bảng ký hiệu"
              className="rounded-md p-1 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-[auto_1fr]">
        {/* Compact Calculator-Style Numpad */}
        <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-2 dark:border-slate-800 dark:bg-slate-800/50">
          <div className="mb-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            Bàn phím số
          </div>
          <div className="grid grid-cols-3 gap-1">
            {NUMPAD_KEYS.map((key) => (
              <button
                key={key}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => onInsert(key)}
                className="flex h-8 w-10 items-center justify-center rounded-md border border-slate-200 bg-white font-mono text-sm font-bold text-slate-800 transition hover:border-blue-400 hover:bg-blue-50 hover:text-blue-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:border-blue-500 dark:hover:bg-slate-700"
              >
                {key}
              </button>
            ))}
          </div>
        </div>

        {/* Math Symbol Groups */}
        <div className="space-y-2">
          {SYMBOL_GROUPS.map((group) => (
            <div key={group.label}>
              <div className="mb-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {group.label}
              </div>
              <div className="flex flex-wrap gap-1">
                {group.symbols.map((sym) => (
                  <button
                    key={sym}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => onInsert(sym)}
                    className="flex h-8 min-w-8 items-center justify-center rounded-md border border-slate-200 bg-slate-50 px-2 font-mono text-sm font-semibold text-slate-800 transition hover:border-blue-400 hover:bg-blue-50 hover:text-blue-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:border-blue-500 dark:hover:bg-slate-700"
                  >
                    {sym}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>

      <p className="mt-2.5 text-[11px] text-slate-500 dark:text-slate-400">
        Có thể dùng dấu , hoặc . cho số thập phân (vd: -1,25 hoặc -1.25)
      </p>
    </div>
  );
}
