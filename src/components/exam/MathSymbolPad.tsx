"use client";

import { useRef, useState, type ReactNode } from "react";
import "katex/dist/katex.min.css";
import { Delete, Keyboard, X } from "lucide-react";
import { hasInvalidDecimalComma } from "@/lib/grading";
import { formatShortAnswerToLatex, renderShortAnswerLatexHtml } from "@/lib/latex";

export type MathPadCategoryKey =
  | "basic"
  | "advanced"
  | "calculus"
  | "geometry"
  | "algebra"
  | "letters";

export interface MathSymbolPadProps {
  value?: string;
  onChange?: (nextValue: string) => void;
  placeholder?: string;
  onInsert?: (symbol: string, cursorOffset?: number) => void;
  onBackspace?: () => void;
  onClear?: () => void;
  onClose?: () => void;
}

// Dot-only numeric keys (comma ',' is intentionally excluded for decimal numbers)
export const NUMPAD_KEYS = ["7", "8", "9", "4", "5", "6", "1", "2", "3", ".", "0"] as const;

interface PadKeySpec {
  id: string;
  insert?: string;
  cursorOffset?: number;
  action?: "backspace" | "shift";
  label: ReactNode;
  title?: string;
  variant?: "default" | "accent" | "danger";
  colSpan?: 1 | 2;
}

const FractionGlyph = () => (
  <span className="inline-flex flex-col items-center justify-center leading-none">
    <span className="h-2 w-2 rounded-[1px] border border-current" />
    <span className="my-[2px] h-[1.5px] w-3.5 bg-current" />
    <span className="h-2 w-2 rounded-[1px] border border-current" />
  </span>
);

const PowerGlyph = () => (
  <span className="inline-flex items-start leading-none">
    <span className="mt-1 h-2.5 w-2.5 rounded-[1px] border border-current" />
    <span className="-ml-0.5 -mt-0.5 h-1.5 w-1.5 rounded-[1px] border border-current" />
  </span>
);

const SubscriptGlyph = () => (
  <span className="inline-flex items-end leading-none">
    <span className="mb-0.5 h-2.5 w-2.5 rounded-[1px] border border-current" />
    <span className="ml-0.5 h-1.5 w-1.5 rounded-[1px] border border-current" />
  </span>
);

const NthRootGlyph = () => (
  <span className="inline-flex items-baseline font-sans text-sm font-semibold">
    <sup className="mr-0.5 text-[10px]">n</sup>
    <span>√</span>
  </span>
);

const CollapseKeyboardIcon = () => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    className="h-4 w-4"
  >
    <rect x="3" y="4" width="18" height="11" rx="2" />
    <path d="M7 8h.01M11 8h.01M15 8h.01M17 8h.01M7 11h10" />
    <path d="M9 18l3 3 3-3" />
  </svg>
);

function symKey(
  id: string,
  insert: string,
  opts?: {
    label?: ReactNode;
    cursorOffset?: number;
    title?: string;
    variant?: "default" | "accent";
  }
): PadKeySpec {
  return {
    id,
    insert,
    label: opts?.label ?? insert,
    cursorOffset: opts?.cursorOffset,
    title: opts?.title ?? insert,
    variant: opts?.variant ?? "default",
  };
}

const BACKSPACE_KEY = (id: string, colSpan: 1 | 2 = 1): PadKeySpec => ({
  id,
  action: "backspace",
  label: <Delete className="h-4 w-4" />,
  title: "Xóa 1 ký tự",
  variant: "danger",
  colSpan,
});

export const MATH_PAD_CATEGORIES: Array<{
  key: MathPadCategoryKey;
  icon: string;
  label: string;
  keys: PadKeySpec[];
}> = [
  {
    key: "basic",
    icon: "123",
    label: "Cơ bản",
    keys: [
      symKey("b-7", "7"),
      symKey("b-8", "8"),
      symKey("b-9", "9"),
      symKey("b-plus", "+"),
      symKey("b-minus", "-"),
      BACKSPACE_KEY("b-bs"),

      symKey("b-4", "4"),
      symKey("b-5", "5"),
      symKey("b-6", "6"),
      symKey("b-mul", "×"),
      symKey("b-div", "÷"),
      symKey("b-pm", "±"),

      symKey("b-1", "1"),
      symKey("b-2", "2"),
      symKey("b-3", "3"),
      symKey("b-colon", ":"),
      symKey("b-bang", "!"),
      symKey("b-frac", "/", {
        label: <FractionGlyph />,
        title: "Phân số (/)",
        variant: "accent",
      }),

      symKey("b-dot", ".", { title: "Dấu chấm thập phân (.)" }),
      symKey("b-0", "0"),
      symKey("b-eq", "="),
      symKey("b-pow", "^", {
        label: <PowerGlyph />,
        title: "Lũy thừa (^)",
        variant: "accent",
      }),
      symKey("b-sub", "_", {
        label: <SubscriptGlyph />,
        title: "Chỉ số dưới (_)",
        variant: "accent",
      }),
      symKey("b-sqrt", "√", { title: "Căn bậc hai (√)", variant: "accent" }),

      symKey("b-lparen", "("),
      symKey("b-rparen", ")"),
      symKey("b-nroot", "ⁿ√", {
        label: <NthRootGlyph />,
        title: "Căn bậc n",
        variant: "accent",
      }),
      symKey("b-parens", "()", {
        label: "(□)",
        cursorOffset: -1,
        title: "Ngoặc tròn ( )",
        variant: "accent",
      }),
      symKey("b-brackets", "[]", {
        label: "[□]",
        cursorOffset: -1,
        title: "Ngoặc vuông [ ]",
      }),
      symKey("b-braces", "{}", {
        label: "{□}",
        cursorOffset: -1,
        title: "Ngoặc nhọn { }",
      }),
    ],
  },
  {
    key: "advanced",
    icon: "≠",
    label: "Nâng cao",
    keys: [
      symKey("a-approx", "≈"),
      symKey("a-eq", "="),
      symKey("a-neq", "≠"),
      symKey("a-leq", "≤"),
      symKey("a-geq", "≥"),
      BACKSPACE_KEY("a-bs"),

      symKey("a-lt", "<"),
      symKey("a-gt", ">"),
      symKey("a-abs", "||", { label: "|□|", cursorOffset: -1, title: "Giá trị tuyệt đối" }),
      symKey("a-norm", "‖‖", { label: "‖□‖", cursorOffset: -1, title: "Chuẩn / Độ dài vectơ" }),
      symKey("a-floor", "⌊⌋", { label: "⌊□⌋", cursorOffset: -1, title: "Phần nguyên dưới" }),
      symKey("a-ceil", "⌈⌉", { label: "⌈□⌉", cursorOffset: -1, title: "Phần nguyên trên" }),

      symKey("a-pi", "π"),
      symKey("a-e", "e"),
      symKey("a-i", "i"),
      symKey("a-inf", "∞"),
      symKey("a-deg", "°"),
      symKey("a-pct", "%"),

      symKey("a-alpha", "α"),
      symKey("a-beta", "β"),
      symKey("a-gamma", "γ"),
      symKey("a-theta", "θ"),
      symKey("a-phi", "φ"),
      symKey("a-lambda", "λ"),
    ],
  },
  {
    key: "calculus",
    icon: "∫",
    label: "Giải tích",
    keys: [
      symKey("c-sin", "sin()", { label: "sin", cursorOffset: -1 }),
      symKey("c-cos", "cos()", { label: "cos", cursorOffset: -1 }),
      symKey("c-tan", "tan()", { label: "tan", cursorOffset: -1 }),
      symKey("c-asin", "sin⁻¹()", { label: "sin⁻¹", cursorOffset: -1 }),
      symKey("c-acos", "cos⁻¹()", { label: "cos⁻¹", cursorOffset: -1 }),
      BACKSPACE_KEY("c-bs"),

      symKey("c-atan", "tan⁻¹()", { label: "tan⁻¹", cursorOffset: -1 }),
      symKey("c-log", "log()", { label: "log", cursorOffset: -1 }),
      symKey("c-ln", "ln()", { label: "ln", cursorOffset: -1 }),
      symKey("c-exp", "e^", { label: "e^x" }),
      symKey("c-partial", "∂"),
      symKey("c-frac", "/", {
        label: <FractionGlyph />,
        title: "Phân số (/)",
        variant: "accent",
      }),

      symKey("c-int", "∫"),
      symKey("c-sum", "∑"),
      symKey("c-prod", "∏"),
      symKey("c-lim", "lim "),
      symKey("c-rarrow1", "→"),
      symKey("c-inf", "∞"),

      symKey("c-larrow", "←"),
      symKey("c-rarrow2", "→"),
      symKey("c-uarrow", "↑"),
      symKey("c-darrow", "↓"),
      symKey("c-dx", "dx"),
      symKey("c-dy", "dy"),
    ],
  },
  {
    key: "geometry",
    icon: "△",
    label: "Hình học",
    keys: [
      symKey("g-angle", "∠"),
      symKey("g-tri", "△"),
      symKey("g-square", "□"),
      symKey("g-circle", "○"),
      symKey("g-cong", "≅"),
      BACKSPACE_KEY("g-bs"),

      symKey("g-deg", "°"),
      symKey("g-perp", "⊥"),
      symKey("g-para", "∥"),
      symKey("g-sim", "~"),
      symKey("g-approx", "≈"),
      symKey("g-sqrt", "√", { variant: "accent" }),

      symKey("g-pi", "π"),
      symKey("g-alpha", "α"),
      symKey("g-beta", "β"),
      symKey("g-gamma", "γ"),
      symKey("g-theta", "θ"),
      symKey("g-phi", "φ"),

      symKey("g-vec", "→"),
      symKey("g-ab", "AB"),
      symKey("g-in", "∈"),
      symKey("g-notin", "∉"),
      symKey("g-lparen", "("),
      symKey("g-rparen", ")"),
    ],
  },
  {
    key: "algebra",
    icon: "∑",
    label: "Đại số",
    keys: [
      symKey("al-N", "ℕ"),
      symKey("al-Z", "ℤ"),
      symKey("al-Q", "ℚ"),
      symKey("al-R", "ℝ"),
      symKey("al-C", "ℂ"),
      BACKSPACE_KEY("al-bs"),

      symKey("al-in", "∈"),
      symKey("al-notin", "∉"),
      symKey("al-sub", "⊂"),
      symKey("al-subeq", "⊆"),
      symKey("al-cup", "∪"),
      symKey("al-cap", "∩"),

      symKey("al-forall", "∀"),
      symKey("al-exists", "∃"),
      symKey("al-not", "¬"),
      symKey("al-and", "∧"),
      symKey("al-or", "∨"),
      symKey("al-diff", "\\"),

      symKey("al-imp", "⇒"),
      symKey("al-limp", "⇐"),
      symKey("al-iff", "⇔"),
      symKey("al-empty", "∅"),
      symKey("al-matrix", "[[,],[,]]", {
        label: "Matrix",
        cursorOffset: -7,
        title: "Chèn ma trận 2×2",
        variant: "accent",
      }),
      symKey("al-inf", "∞"),
    ],
  },
  {
    key: "letters",
    icon: "A",
    label: "Chữ cái",
    keys: [
      ..."abcdefghijklmnopqrstuvwx".split("").map((ch) => symKey(`l-${ch}`, ch)),
      symKey("l-y", "y"),
      symKey("l-z", "z"),
      {
        id: "l-shift",
        action: "shift",
        label: "⇧",
        title: "Chuyển chữ hoa / chữ thường",
        variant: "accent",
        colSpan: 2,
      },
      BACKSPACE_KEY("l-bs", 2),
    ],
  },
];

export default function MathSymbolPad({
  value,
  onChange,
  placeholder = "Đáp án của bạn",
  onInsert,
  onBackspace,
  onClear,
  onClose,
}: MathSymbolPadProps) {
  const [inputMode, setInputMode] = useState<"fx" | "keyboard">("keyboard");
  const [activeCategory, setActiveCategory] = useState<MathPadCategoryKey>("basic");
  const [isGridVisible, setIsGridVisible] = useState(true);
  const [isUppercase, setIsUppercase] = useState(false);

  const fxInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const isControlled = typeof value === "string" && typeof onChange === "function";
  const currentStr = value ?? "";
  const commaWarning = hasInvalidDecimalComma(currentStr);
  const trimmedStr = currentStr.trim();
  const previewTex = trimmedStr ? formatShortAnswerToLatex(trimmedStr) : null;
  const hasMathSyntax = Boolean(
    trimmedStr &&
      ((previewTex !== null && /[\\^_{}]/.test(previewTex)) ||
        trimmedStr.includes("$") ||
        trimmedStr.includes("\\(") ||
        trimmedStr.includes("\\["))
  );
  const rawPreviewHtml = hasMathSyntax
    ? renderShortAnswerLatexHtml(trimmedStr)
    : "";
  // Hide broken preview while the user is mid-expression (e.g. "\frac{1}{", "\sqrt{", "2^")
  const showLatexPreview = Boolean(
    hasMathSyntax &&
      rawPreviewHtml.includes('class="katex"') &&
      !rawPreviewHtml.includes("katex-error")
  );
  const previewHtml = showLatexPreview ? rawPreviewHtml : "";

  const handleInsertText = (text: string, cursorOffset = 0) => {
    if (isControlled && fxInputRef.current && inputMode === "fx") {
      const el = fxInputRef.current;
      const start = el.selectionStart ?? currentStr.length;
      const end = el.selectionEnd ?? currentStr.length;
      const nextVal = currentStr.slice(0, start) + text + currentStr.slice(end);
      onChange!(nextVal);
      const nextPos = Math.max(0, start + text.length + cursorOffset);
      requestAnimationFrame(() => {
        el.focus();
        el.setSelectionRange(nextPos, nextPos);
      });
      return;
    }
    onInsert?.(text, cursorOffset);
  };

  const handlePadBackspace = () => {
    if (isControlled && fxInputRef.current && inputMode === "fx") {
      const el = fxInputRef.current;
      const start = el.selectionStart ?? currentStr.length;
      const end = el.selectionEnd ?? currentStr.length;
      let nextVal = currentStr;
      let nextPos = start;
      if (start !== end) {
        nextVal = currentStr.slice(0, start) + currentStr.slice(end);
        nextPos = start;
      } else if (start > 0) {
        nextVal = currentStr.slice(0, start - 1) + currentStr.slice(start);
        nextPos = start - 1;
      }
      onChange!(nextVal);
      requestAnimationFrame(() => {
        el.focus();
        el.setSelectionRange(nextPos, nextPos);
      });
      return;
    }
    onBackspace?.();
  };

  const handlePadClear = () => {
    if (isControlled) {
      onChange!("");
      requestAnimationFrame(() => {
        const el = inputMode === "keyboard" ? textareaRef.current : fxInputRef.current;
        if (el) {
          el.focus();
          el.setSelectionRange(0, 0);
        }
      });
      return;
    }
    onClear?.();
  };

  const moveCursor = (direction: "left" | "right" | "start" | "end") => {
    const el = fxInputRef.current;
    if (!el) return;
    const len = currentStr.length;
    const cur = el.selectionStart ?? len;
    let next = cur;
    if (direction === "left") next = Math.max(0, cur - 1);
    else if (direction === "right") next = Math.min(len, cur + 1);
    else if (direction === "start") next = 0;
    else if (direction === "end") next = len;
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(next, next);
    });
  };

  const currentTab =
    MATH_PAD_CATEGORIES.find((cat) => cat.key === activeCategory) ??
    MATH_PAD_CATEGORIES[0];

  const handleKeyPress = (keySpec: PadKeySpec) => {
    if (keySpec.action === "backspace") {
      handlePadBackspace();
      return;
    }
    if (keySpec.action === "shift") {
      setIsUppercase((prev) => !prev);
      return;
    }
    if (keySpec.insert !== undefined) {
      const insertText =
        activeCategory === "letters" && isUppercase
          ? keySpec.insert.toUpperCase()
          : keySpec.insert;
      handleInsertText(insertText, keySpec.cursorOffset ?? 0);
    }
  };

  return (
    <div className="mt-3 rounded-2xl border border-slate-200/85 bg-white/85 p-3.5 shadow-[0_10px_30px_rgba(15,23,42,0.06)] ring-1 ring-inset ring-white/70 backdrop-blur-xl dark:border-white/12 dark:bg-slate-900/78 dark:shadow-[0_12px_36px_rgba(0,0,0,0.4)] dark:ring-white/6">
      {/* Top mode switcher + Clear all */}
      <div className="flex items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label="Chế độ nhập đáp án"
          className="inline-flex items-center gap-0.5 rounded-xl border border-slate-200/70 bg-slate-100/85 p-1 dark:border-white/10 dark:bg-slate-800/80"
        >
          <button
            type="button"
            role="tab"
            aria-selected={inputMode === "keyboard"}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setInputMode("keyboard")}
            title="Chế độ bàn phím văn bản"
            className={`inline-flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold transition ${
              inputMode === "keyboard"
                ? "bg-white text-blue-600 shadow-xs ring-1 ring-inset ring-slate-200/60 dark:bg-slate-700 dark:text-sky-300 dark:ring-white/10"
                : "text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
            }`}
          >
            <Keyboard className="h-3.5 w-3.5" />
            <span>Nhập</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={inputMode === "fx"}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              setInputMode("fx");
              setIsGridVisible(true);
            }}
            title="Chế độ công thức & ký hiệu toán học"
            className={`inline-flex h-7 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold transition ${
              inputMode === "fx"
                ? "bg-white text-blue-600 shadow-xs ring-1 ring-inset ring-slate-200/60 dark:bg-slate-700 dark:text-sky-300 dark:ring-white/10"
                : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
            }`}
          >
            <span className="font-serif text-sm font-bold italic leading-none">fx</span>
            <span>Toán</span>
          </button>
        </div>

        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={handlePadClear}
          className="inline-flex items-center gap-1 rounded-xl border border-rose-200/80 bg-rose-50/80 px-2.5 py-1.5 text-xs font-semibold text-rose-600 transition hover:bg-rose-100 dark:border-rose-500/25 dark:bg-rose-500/12 dark:text-rose-300 dark:hover:bg-rose-500/20"
        >
          <X className="h-3.5 w-3.5" />
          <span>Xóa tất cả</span>
        </button>
      </div>

      {/* Mode 1: Plain Keyboard textarea */}
      {inputMode === "keyboard" ? (
        <div className="mt-3">
          <textarea
            ref={textareaRef}
            rows={3}
            value={currentStr}
            onChange={(e) => onChange?.(e.target.value)}
            placeholder={placeholder}
            className="w-full select-text resize-y rounded-xl border border-slate-200/90 bg-slate-50/70 px-3.5 py-2.5 text-sm font-medium text-slate-900 placeholder:text-slate-400 transition focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-500/15 focus:outline-none dark:border-white/12 dark:bg-slate-950/75 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-sky-400 dark:focus:bg-slate-950"
          />
          {commaWarning && (
            <p className="mt-2 rounded-xl border border-rose-200/90 bg-rose-50/90 px-3 py-1.5 text-xs font-medium text-rose-700 dark:border-rose-500/30 dark:bg-rose-950/50 dark:text-rose-300">
              Chỉ chấp nhận dấu chấm (.) cho số thập phân. Dấu phẩy (,) không được tính.
            </p>
          )}
          {showLatexPreview && (
            <div className="mt-2 flex flex-wrap items-center gap-2.5 rounded-xl border border-blue-200/75 bg-gradient-to-r from-blue-50/85 via-sky-50/70 to-indigo-50/75 px-3 py-2 text-xs text-slate-700 dark:border-sky-400/25 dark:from-blue-950/45 dark:via-slate-900/60 dark:to-indigo-950/40 dark:text-slate-200">
              <span className="rounded-md bg-white/80 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-blue-700 uppercase shadow-2xs dark:bg-sky-500/15 dark:text-sky-300">
                Hiển thị:
              </span>
              <span
                className="text-base leading-normal text-slate-900 dark:text-white"
                dangerouslySetInnerHTML={{ __html: previewHtml }}
              />
            </div>
          )}
        </div>
      ) : (
        <>
          {/* Mode 2: fx input bar with [÷×] keypad toggle */}
          {isControlled && (
            <div className="mt-3 flex items-center gap-2 rounded-xl border border-slate-200/90 bg-slate-50/75 p-1.5 pl-2.5 transition focus-within:border-blue-500 focus-within:bg-white focus-within:ring-2 focus-within:ring-blue-500/15 dark:border-white/12 dark:bg-slate-950/75 dark:focus-within:border-sky-400 dark:focus-within:bg-slate-950">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-blue-100/80 font-serif text-xs font-bold italic text-blue-700 dark:bg-sky-500/20 dark:text-sky-300">
                fx
              </span>
              <input
                ref={fxInputRef}
                type="text"
                value={currentStr}
                onChange={(e) => onChange!(e.target.value)}
                placeholder={placeholder}
                className="min-w-0 flex-1 select-text bg-transparent text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100 dark:placeholder:text-slate-500"
              />
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setIsGridVisible((prev) => !prev)}
                title={isGridVisible ? "Thu gọn bảng ký hiệu" : "Mở bảng ký hiệu"}
                className={`inline-flex h-8 w-9 shrink-0 items-center justify-center rounded-lg border text-xs font-bold transition ${
                  isGridVisible
                    ? "border-blue-200 bg-blue-50 text-blue-600 shadow-2xs dark:border-sky-500/30 dark:bg-sky-500/15 dark:text-sky-300"
                    : "border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-white/10 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                }`}
              >
                ÷×
              </button>
            </div>
          )}

          {commaWarning && (
            <p className="mt-2 rounded-xl border border-rose-200/90 bg-rose-50/90 px-3 py-1.5 text-xs font-medium text-rose-700 dark:border-rose-500/30 dark:bg-rose-950/50 dark:text-rose-300">
              Chỉ chấp nhận dấu chấm (.) cho số thập phân. Dấu phẩy (,) không được tính.
            </p>
          )}
          {showLatexPreview && (
            <div className="mt-2 flex flex-wrap items-center gap-2.5 rounded-xl border border-blue-200/75 bg-gradient-to-r from-blue-50/85 via-sky-50/70 to-indigo-50/75 px-3 py-2 text-xs text-slate-700 dark:border-sky-400/25 dark:from-blue-950/45 dark:via-slate-900/60 dark:to-indigo-950/40 dark:text-slate-200">
              <span className="rounded-md bg-white/80 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-blue-700 uppercase shadow-2xs dark:bg-sky-500/15 dark:text-sky-300">
                Hiển thị:
              </span>
              <span
                className="text-base leading-normal text-slate-900 dark:text-white"
                dangerouslySetInnerHTML={{ __html: previewHtml }}
              />
            </div>
          )}

          {isGridVisible && (
            <div className="mt-3 rounded-2xl border border-slate-200/75 bg-slate-100/65 p-2.5 dark:border-white/8 dark:bg-slate-950/55">
              {/* Category Pill Tabs */}
              <div className="mb-2.5 flex items-center gap-1 overflow-x-auto rounded-xl bg-white/60 p-1 shadow-inner shadow-slate-900/[0.02] dark:bg-white/[0.04]">
                {MATH_PAD_CATEGORIES.map((cat) => {
                  const isActive = cat.key === activeCategory;
                  return (
                    <button
                      key={cat.key}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => setActiveCategory(cat.key)}
                      className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs transition ${
                        isActive
                          ? "bg-gradient-to-r from-blue-600 to-indigo-600 font-semibold text-white shadow-sm shadow-blue-600/20 dark:from-sky-500 dark:to-indigo-500"
                          : "font-medium text-slate-600 hover:bg-white/80 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-slate-100"
                      }`}
                    >
                      <span className="font-serif text-xs opacity-90">{cat.icon}</span>
                      <span>{cat.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* 6-column tactile key grid */}
              <div className="grid grid-cols-6 gap-1.5">
                {currentTab.keys.map((keySpec) => {
                  const displayLabel =
                    activeCategory === "letters" &&
                    typeof keySpec.label === "string" &&
                    keySpec.insert !== undefined &&
                    isUppercase
                      ? keySpec.label.toUpperCase()
                      : keySpec.label;

                  const variantClasses =
                    keySpec.action === "shift" && isUppercase
                      ? "border-blue-600 bg-gradient-to-b from-blue-500 to-blue-600 text-white shadow-sm shadow-blue-600/25 hover:brightness-110"
                      : keySpec.variant === "danger"
                        ? "border-rose-200/90 bg-rose-50/90 text-rose-600 hover:bg-rose-100 dark:border-rose-500/25 dark:bg-rose-500/12 dark:text-rose-300 dark:hover:bg-rose-500/22"
                        : keySpec.variant === "accent"
                          ? "border-blue-200/85 bg-gradient-to-b from-blue-50 to-sky-50/90 text-blue-700 hover:from-blue-100 hover:to-sky-100 dark:border-sky-500/25 dark:from-sky-500/16 dark:to-indigo-500/12 dark:text-sky-200 dark:hover:from-sky-500/25 dark:hover:to-indigo-500/20"
                          : "border-slate-200/90 bg-white text-slate-800 hover:border-blue-300 hover:bg-blue-50/40 dark:border-white/10 dark:bg-slate-800/90 dark:text-slate-100 dark:hover:border-sky-400/50 dark:hover:bg-slate-700/90";

                  return (
                    <button
                      key={keySpec.id}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => handleKeyPress(keySpec)}
                      title={keySpec.title}
                      className={`flex h-10 items-center justify-center rounded-xl border text-sm font-medium shadow-[0_1.5px_0_rgba(15,23,42,0.06)] transition active:translate-y-[1px] active:scale-[0.98] ${
                        keySpec.colSpan === 2 ? "col-span-2" : ""
                      } ${variantClasses}`}
                    >
                      {displayLabel}
                    </button>
                  );
                })}
              </div>

              {/* Bottom cursor navigation & collapse bar */}
              <div className="mt-2.5 flex items-center gap-1.5 border-t border-slate-200/80 pt-2.5 dark:border-white/10">
                <div className="grid flex-1 grid-cols-4 gap-1 rounded-xl bg-white/60 p-0.5 dark:bg-white/[0.04]">
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => moveCursor("left")}
                    title="Di chuyển con trỏ sang trái"
                    className="flex h-8 items-center justify-center rounded-lg text-base font-medium text-slate-700 transition hover:bg-white hover:shadow-2xs dark:text-slate-200 dark:hover:bg-white/10"
                  >
                    ‹
                  </button>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => moveCursor("right")}
                    title="Di chuyển con trỏ sang phải"
                    className="flex h-8 items-center justify-center rounded-lg text-base font-medium text-slate-700 transition hover:bg-white hover:shadow-2xs dark:text-slate-200 dark:hover:bg-white/10"
                  >
                    ›
                  </button>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => moveCursor("start")}
                    title="Về đầu dòng"
                    className="flex h-8 items-center justify-center rounded-lg text-base font-medium text-slate-700 transition hover:bg-white hover:shadow-2xs dark:text-slate-200 dark:hover:bg-white/10"
                  >
                    ⌃
                  </button>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => moveCursor("end")}
                    title="Về cuối dòng"
                    className="flex h-8 items-center justify-center rounded-lg text-base font-medium text-slate-700 transition hover:bg-white hover:shadow-2xs dark:text-slate-200 dark:hover:bg-white/10"
                  >
                    ⌄
                  </button>
                </div>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    if (onClose) onClose();
                    else setIsGridVisible(false);
                  }}
                  title="Đóng bàn phím toán học"
                  className="flex h-9 w-11 shrink-0 items-center justify-center rounded-xl border border-rose-200/90 bg-rose-50/90 text-rose-600 transition hover:bg-rose-100 active:scale-[0.97] dark:border-rose-500/25 dark:bg-rose-500/12 dark:text-rose-300 dark:hover:bg-rose-500/22"
                >
                  <CollapseKeyboardIcon />
                </button>
              </div>
            </div>
          )}
        </>
      )}

      <p className="mt-2.5 flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
        <span>Dùng dấu chấm</span>
        <code className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-bold text-slate-700 dark:bg-white/10 dark:text-slate-200">
          .
        </code>
        <span>cho số thập phân</span>
      </p>
    </div>
  );
}
