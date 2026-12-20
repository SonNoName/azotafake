"use client";

import { ChevronDown, ChevronUp, Highlighter, Trash2, X } from "lucide-react";

// shortcut: client-side highlight state only, no DB persistence across devices
export type HighlightColorKey = "yellow" | "teal" | "blue" | "purple" | "orange";

export interface HighlightItem {
  id: string;
  color: HighlightColorKey;
  hex: string;
  text: string;
}

export const HIGHLIGHT_COLORS: Array<{
  key: HighlightColorKey;
  label: string;
  hex: string;
}> = [
  { key: "yellow", label: "Vàng", hex: "#fde047" },
  { key: "teal", label: "Ngọc", hex: "#5eead4" },
  { key: "blue", label: "Xanh dương", hex: "#7dd3fc" },
  { key: "purple", label: "Tím", hex: "#d8b4fe" },
  { key: "orange", label: "Cam", hex: "#fdba74" },
];

export function getHighlightHex(color: HighlightColorKey): string {
  return HIGHLIGHT_COLORS.find((c) => c.key === color)?.hex ?? "#fde047";
}

function isInsideHighlightable(node: Node | null): boolean {
  let cur: Node | null = node;
  while (cur) {
    if (cur instanceof HTMLElement) {
      if (cur.classList.contains("exam-highlightable")) return true;
      if (cur.tagName === "INPUT" || cur.tagName === "TEXTAREA") return false;
    }
    cur = cur.parentNode;
  }
  return false;
}

function isInsideKatex(node: Node | null): boolean {
  let cur: Node | null = node;
  while (cur) {
    if (cur instanceof HTMLElement && cur.classList.contains("katex")) return true;
    cur = cur.parentNode;
  }
  return false;
}

function shouldSkipTextNode(node: Text): boolean {
  let cur: Node | null = node.parentNode;
  while (cur) {
    if (cur instanceof HTMLElement) {
      if (cur.hasAttribute("data-hl-id")) return true;
      if (cur.classList.contains("katex-mathml")) return true;
      if (cur.tagName === "INPUT" || cur.tagName === "TEXTAREA" || cur.tagName === "SCRIPT") {
        return true;
      }
    }
    cur = cur.parentNode;
  }
  return false;
}

/**
 * Safely wraps a DOM Selection range inside `.exam-highlightable` elements using
 * per-text-node `<mark data-hl-id="...">` wrappers so crossing inline/KaTeX nodes never throws.
 * When `expandCollapsedWord` is true, a single click/tap on a word expands to that word.
 */
export function applySelectionHighlight(
  container: HTMLElement,
  color: HighlightColorKey,
  id: string,
  opts?: { expandCollapsedWord?: boolean }
): HighlightItem | null {
  if (typeof window === "undefined") return null;
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) return null;

  let range = selection.getRangeAt(0);
  if (selection.isCollapsed) {
    if (
      !opts?.expandCollapsedWord ||
      !selection.anchorNode ||
      selection.anchorNode.nodeType !== Node.TEXT_NODE ||
      isInsideKatex(selection.anchorNode) ||
      !isInsideHighlightable(selection.anchorNode) ||
      shouldSkipTextNode(selection.anchorNode as Text)
    ) {
      return null;
    }
    const textNode = selection.anchorNode as Text;
    const content = textNode.data;
    const offset = Math.min(Math.max(0, selection.anchorOffset), content.length);
    const isWordChar = (ch: string) => /[\p{L}\p{N}_-]/u.test(ch);
    let start = offset;
    let end = offset;
    if (start > 0 && !isWordChar(content[start] ?? "") && isWordChar(content[start - 1] ?? "")) {
      start -= 1;
      end = start;
    }
    if (!isWordChar(content[start] ?? "")) return null;
    while (start > 0 && isWordChar(content[start - 1] ?? "")) start -= 1;
    while (end < content.length && isWordChar(content[end] ?? "")) end += 1;
    if (end <= start) return null;
    const wordRange = document.createRange();
    wordRange.setStart(textNode, start);
    wordRange.setEnd(textNode, end);
    range = wordRange;
  }

  const rawText = range.toString().replace(/\s+/g, " ").trim();
  if (!rawText) return null;

  if (
    !container.contains(range.startContainer) ||
    !container.contains(range.endContainer) ||
    !isInsideHighlightable(range.startContainer) ||
    !isInsideHighlightable(range.endContainer)
  ) {
    return null;
  }

  const hex = getHighlightHex(color);
  const walker = document.createTreeWalker(
    range.commonAncestorContainer.nodeType === Node.TEXT_NODE
      ? range.commonAncestorContainer.parentNode ?? container
      : range.commonAncestorContainer,
    NodeFilter.SHOW_TEXT
  );

  const slices: Array<{ node: Text; start: number; end: number }> = [];
  let current = walker.nextNode();
  while (current) {
    const textNode = current as Text;
    if (
      textNode.data.length > 0 &&
      !shouldSkipTextNode(textNode) &&
      isInsideHighlightable(textNode) &&
      range.intersectsNode(textNode)
    ) {
      const start = textNode === range.startContainer ? range.startOffset : 0;
      const end =
        textNode === range.endContainer ? range.endOffset : textNode.data.length;
      if (end > start && textNode.data.slice(start, end).trim().length > 0) {
        slices.push({ node: textNode, start, end });
      }
    }
    current = walker.nextNode();
  }

  if (slices.length === 0) return null;

  for (const slice of slices) {
    let target = slice.node;
    if (slice.end < target.data.length) {
      target.splitText(slice.end);
    }
    if (slice.start > 0) {
      target = target.splitText(slice.start);
    }
    const mark = document.createElement("mark");
    mark.setAttribute("data-hl-id", id);
    mark.style.backgroundColor = hex;
    mark.style.borderRadius = "4px";
    mark.style.padding = "0 2px";
    mark.style.color = "#0f172a";
    target.parentNode?.insertBefore(mark, target);
    mark.appendChild(target);
  }

  selection.removeAllRanges();
  return {
    id,
    color,
    hex,
    text: rawText.length > 140 ? `${rawText.slice(0, 140)}…` : rawText,
  };
}

export function unwrapHighlightById(container: HTMLElement, id: string): void {
  const marks = container.querySelectorAll(`mark[data-hl-id="${CSS.escape(id)}"]`);
  marks.forEach((mark) => {
    const parent = mark.parentNode;
    if (!parent) return;
    while (mark.firstChild) {
      parent.insertBefore(mark.firstChild, mark);
    }
    parent.removeChild(mark);
    parent.normalize();
  });
}

export function unwrapAllHighlights(container: HTMLElement): void {
  const marks = container.querySelectorAll("mark[data-hl-id]");
  marks.forEach((mark) => {
    const parent = mark.parentNode;
    if (!parent) return;
    while (mark.firstChild) {
      parent.insertBefore(mark.firstChild, mark);
    }
    parent.removeChild(mark);
    parent.normalize();
  });
}

export interface ExamHighlighterProps {
  isOpen: boolean;
  isCollapsed: boolean;
  activeColor: HighlightColorKey;
  highlights: HighlightItem[];
  onToggleCollapse: () => void;
  onClose: () => void;
  onSelectColor: (color: HighlightColorKey) => void;
  onScrollToHighlight: (id: string) => void;
  onRemoveHighlight: (id: string) => void;
  onClearAll: () => void;
}

export default function ExamHighlighter({
  isOpen,
  isCollapsed,
  activeColor,
  highlights,
  onToggleCollapse,
  onClose,
  onSelectColor,
  onScrollToHighlight,
  onRemoveHighlight,
  onClearAll,
}: ExamHighlighterProps) {
  if (!isOpen) return null;

  const countsByColor = HIGHLIGHT_COLORS.reduce<Record<HighlightColorKey, number>>(
    (acc, item) => {
      acc[item.key] = highlights.filter((h) => h.color === item.key).length;
      return acc;
    },
    { yellow: 0, teal: 0, blue: 0, purple: 0, orange: 0 }
  );

  return (
    <div
      role="dialog"
      aria-label="Đánh dấu của bạn"
      className="fixed top-20 right-4 z-40 w-[min(92vw,23rem)] rounded-2xl border border-slate-200 bg-white/95 shadow-2xl backdrop-blur dark:border-slate-700 dark:bg-slate-900/95"
    >
      {/* Popover Header */}
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3 dark:border-slate-800">
        <div className="flex items-center gap-2">
          <Highlighter className="h-4 w-4 text-blue-600 dark:text-blue-400" />
          <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
            Đánh dấu của bạn
          </span>
          <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-blue-100 px-1.5 text-[11px] font-bold text-blue-700 dark:bg-blue-950/70 dark:text-blue-300">
            {highlights.length}
          </span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={isCollapsed ? "Mở rộng bảng đánh dấu" : "Thu gọn bảng đánh dấu"}
            className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            {isCollapsed ? (
              <ChevronDown className="h-4 w-4" />
            ) : (
              <ChevronUp className="h-4 w-4" />
            )}
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng bảng đánh dấu"
            className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {!isCollapsed && (
        <div className="space-y-3 p-4">
          <p className="rounded-xl border border-blue-100 bg-blue-50/70 px-3 py-2 text-xs leading-relaxed text-blue-900 dark:border-blue-900/50 dark:bg-blue-950/40 dark:text-blue-200">
            Đang bật chế độ đánh dấu: chạm vào một từ, hoặc nhấn giữ rồi kéo (máy tính: kéo chuột) trên đề hay đáp án để chọn đoạn. Lúc này chạm vào đáp án sẽ không chọn đáp án — đóng bảng này để làm bài tiếp.
          </p>

          {/* 5 Highlight Color Dots with Per-Color Counts */}
          <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-slate-800/60">
            {HIGHLIGHT_COLORS.map((c) => {
              const isSelected = activeColor === c.key;
              return (
                <button
                  key={c.key}
                  type="button"
                  onClick={() => onSelectColor(c.key)}
                  title={`Màu ${c.label}`}
                  className="flex flex-col items-center gap-1"
                >
                  <span
                    className={`h-6 w-6 rounded-full border border-slate-300 transition dark:border-slate-600 ${
                      isSelected
                        ? "ring-2 ring-blue-600 ring-offset-2 dark:ring-blue-400 dark:ring-offset-slate-900"
                        : "hover:scale-105"
                    }`}
                    style={{ backgroundColor: c.hex }}
                  />
                  <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    {countsByColor[c.key]}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Scrollable Highlight Snippets List */}
          <div className="max-h-48 space-y-1.5 overflow-y-auto pr-1">
            {highlights.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 py-5 text-center text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
                Chưa có đoạn nào được đánh dấu.
              </div>
            ) : (
              highlights.map((item) => (
                <div
                  key={item.id}
                  className="flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-800/70"
                >
                  <span
                    className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full border border-slate-300"
                    style={{ backgroundColor: item.hex }}
                  />
                  <button
                    type="button"
                    onClick={() => onScrollToHighlight(item.id)}
                    className="min-w-0 flex-1 text-left leading-relaxed text-slate-800 hover:underline dark:text-slate-100"
                  >
                    {item.text}
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemoveHighlight(item.id)}
                    aria-label="Xóa đoạn đánh dấu"
                    className="shrink-0 rounded p-0.5 text-slate-400 hover:bg-slate-200 hover:text-rose-600 dark:hover:bg-slate-700 dark:hover:text-rose-400"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>

          <button
            type="button"
            disabled={highlights.length === 0}
            onClick={onClearAll}
            className="inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-sm font-semibold text-rose-700 transition hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-45 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300 dark:hover:bg-rose-900/40"
          >
            <Trash2 className="h-4 w-4" />
            Xóa tất cả đánh dấu
          </button>
        </div>
      )}
    </div>
  );
}
