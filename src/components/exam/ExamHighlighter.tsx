"use client";

import { useEffect, useRef, type RefObject } from "react";
import { ChevronDown, ChevronUp, Highlighter, Trash2, X } from "lucide-react";

// shortcut: client-side highlight state only, no DB persistence across devices
export type HighlightColorKey = "yellow" | "teal" | "blue" | "purple" | "orange";

export interface HighlightItem {
  id: string;
  color: HighlightColorKey;
  hex: string;
  text: string;
  questionId?: string;
  sectionId?: string;
  matchText?: string;
  matchIndex?: number;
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

export function loadSavedHighlights(storageKey: string): HighlightItem[] {
  if (typeof window === "undefined" || !storageKey) return [];
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is HighlightItem =>
        Boolean(item) &&
        typeof item === "object" &&
        typeof (item as HighlightItem).id === "string" &&
        typeof (item as HighlightItem).text === "string"
    );
  } catch {
    return [];
  }
}

export function saveHighlights(storageKey: string, items: HighlightItem[]): void {
  if (typeof window === "undefined" || !storageKey) return;
  try {
    if (items.length === 0) {
      window.localStorage.removeItem(storageKey);
    } else {
      window.localStorage.setItem(storageKey, JSON.stringify(items));
    }
  } catch {
    // ignore storage quota errors
  }
}

export function clearSavedHighlights(storageKey: string): void {
  if (typeof window === "undefined" || !storageKey) return;
  try {
    window.localStorage.removeItem(storageKey);
  } catch {
    // ignore storage errors
  }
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

function wrapRangeWithMark(
  container: HTMLElement,
  range: Range,
  id: string,
  hex: string
): boolean {
  const rootNode =
    range.commonAncestorContainer.nodeType === Node.TEXT_NODE
      ? range.commonAncestorContainer.parentNode ?? container
      : range.commonAncestorContainer;

  const walker = document.createTreeWalker(rootNode, NodeFilter.SHOW_TEXT);
  const slices: Array<{ node: Text; start: number; end: number }> = [];
  let current = walker.nextNode();

  while (current) {
    const textNode = current as Text;
    if (
      textNode.data.length > 0 &&
      !shouldSkipTextNode(textNode) &&
      !isInsideKatex(textNode) &&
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

  if (slices.length === 0) return false;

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

  return true;
}

function resolveQuestionIdFromNode(node: Node | null): string | undefined {
  const el = node instanceof HTMLElement ? node : node?.parentElement;
  const card = el?.closest('[id^="q-card-"], [data-question-id]');
  if (!card) return undefined;
  const dataId = card.getAttribute("data-question-id");
  if (dataId) return dataId;
  if (card.id.startsWith("q-card-")) {
    return card.id.slice("q-card-".length) || undefined;
  }
  return undefined;
}

function resolveSectionIdFromNode(node: Node | null): string | undefined {
  const el = node instanceof HTMLElement ? node : node?.parentElement;
  const sec = el?.closest("[data-section-id]");
  const id = sec?.getAttribute("data-section-id");
  return id || undefined;
}

/**
 * Extracts normalized non-KaTeX text inside `range` using the exact same rules
 * as `buildNormalizedTextIndex` so F5 restore matches even across math formulas.
 */
function extractHighlightMatchText(range: Range): string {
  const rootNode =
    range.commonAncestorContainer.nodeType === Node.TEXT_NODE
      ? range.commonAncestorContainer.parentNode
      : range.commonAncestorContainer;
  if (!rootNode) return "";

  const walker = document.createTreeWalker(rootNode, NodeFilter.SHOW_TEXT);
  const chars: string[] = [];
  let current = walker.nextNode();

  while (current) {
    const textNode = current as Text;
    if (
      textNode.data.length > 0 &&
      !shouldSkipTextNode(textNode) &&
      !isInsideKatex(textNode) &&
      isInsideHighlightable(textNode) &&
      range.intersectsNode(textNode)
    ) {
      const start = textNode === range.startContainer ? range.startOffset : 0;
      const end =
        textNode === range.endContainer ? range.endOffset : textNode.data.length;
      for (let i = start; i < end; i++) {
        const ch = textNode.data[i];
        if (/\s/.test(ch)) {
          if (chars.length > 0 && chars[chars.length - 1] !== " ") {
            chars.push(" ");
          }
        } else {
          chars.push(ch);
        }
      }
    }
    current = walker.nextNode();
  }

  if (chars.length > 0 && chars[chars.length - 1] === " ") {
    chars.pop();
  }
  return chars.join("");
}

function getHighlightScopeCandidates(
  root: HTMLElement | Document,
  questionId?: string,
  sectionId?: string
): HTMLElement[] {
  if (questionId) {
    const card = root.querySelector(
      `#${CSS.escape(`q-card-${questionId}`)}, [data-question-id="${CSS.escape(questionId)}"]`
    );
    if (card instanceof HTMLElement) {
      return card.classList.contains("exam-highlightable")
        ? [card]
        : Array.from(card.querySelectorAll<HTMLElement>(".exam-highlightable"));
    }
  }
  if (sectionId) {
    const secEl = root.querySelector(`[data-section-id="${CSS.escape(sectionId)}"]`);
    if (secEl instanceof HTMLElement) {
      return secEl.classList.contains("exam-highlightable")
        ? [secEl]
        : Array.from(secEl.querySelectorAll<HTMLElement>(".exam-highlightable"));
    }
  }
  return Array.from(root.querySelectorAll<HTMLElement>(".exam-highlightable"));
}

function countPrecedingMatchOccurrences(
  container: HTMLElement,
  range: Range,
  needle: string,
  questionId?: string,
  sectionId?: string
): number | undefined {
  if (!needle) return undefined;
  const candidates = getHighlightScopeCandidates(container, questionId, sectionId);
  let count = 0;

  for (const el of candidates) {
    const { normStr, startMap } = buildNormalizedTextIndex(el, true);
    let searchFrom = 0;
    while (searchFrom <= normStr.length) {
      const idx = normStr.indexOf(needle, searchFrom);
      if (idx === -1) break;
      const pos = startMap[idx];
      if (!pos) break;

      if (el.contains(range.startContainer)) {
        const candRange = document.createRange();
        candRange.setStart(pos.node, pos.offset);
        candRange.collapse(true);
        const cmp = candRange.compareBoundaryPoints(Range.START_TO_START, range);
        if (cmp >= 0) {
          return count;
        }
      }
      count++;
      searchFrom = idx + Math.max(1, needle.length);
    }
    if (el.contains(range.startContainer)) {
      return count;
    }
  }

  return undefined;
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

  const questionId = resolveQuestionIdFromNode(range.startContainer);
  const sectionId = questionId ? undefined : resolveSectionIdFromNode(range.startContainer);
  const normalizedMatchText = extractHighlightMatchText(range);
  const matchIndex = normalizedMatchText
    ? countPrecedingMatchOccurrences(
        container,
        range,
        normalizedMatchText,
        questionId,
        sectionId
      )
    : undefined;
  const hex = getHighlightHex(color);
  if (!wrapRangeWithMark(container, range, id, hex)) return null;

  selection.removeAllRanges();
  const displaySource = rawText || normalizedMatchText;
  const displayText =
    displaySource.length > 140 ? `${displaySource.slice(0, 140)}…` : displaySource;
  return {
    id,
    color,
    hex,
    text: displayText,
    ...(questionId ? { questionId } : {}),
    ...(sectionId ? { sectionId } : {}),
    ...(normalizedMatchText && normalizedMatchText !== displayText
      ? { matchText: normalizedMatchText }
      : {}),
    ...(typeof matchIndex === "number" ? { matchIndex } : {}),
  };
}

interface TextPos {
  node: Text;
  offset: number;
}

function shouldSkipTextNodeForIndex(node: Text, includeMarked: boolean): boolean {
  let cur: Node | null = node.parentNode;
  while (cur) {
    if (cur instanceof HTMLElement) {
      if (!includeMarked && cur.hasAttribute("data-hl-id")) return true;
      if (cur.classList.contains("katex-mathml")) return true;
      if (cur.tagName === "INPUT" || cur.tagName === "TEXTAREA" || cur.tagName === "SCRIPT") {
        return true;
      }
    }
    cur = cur.parentNode;
  }
  return false;
}

function buildNormalizedTextIndex(
  el: HTMLElement,
  includeMarked = false
): {
  normStr: string;
  startMap: TextPos[];
  endMap: TextPos[];
} {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const normChars: string[] = [];
  const startMap: TextPos[] = [];
  const endMap: TextPos[] = [];

  let current = walker.nextNode();
  while (current) {
    const textNode = current as Text;
    if (
      textNode.data.length > 0 &&
      !shouldSkipTextNodeForIndex(textNode, includeMarked) &&
      !isInsideKatex(textNode)
    ) {
      for (let i = 0; i < textNode.data.length; i++) {
        const ch = textNode.data[i];
        if (/\s/.test(ch)) {
          if (normChars.length > 0 && normChars[normChars.length - 1] !== " ") {
            normChars.push(" ");
            startMap.push({ node: textNode, offset: i });
            endMap.push({ node: textNode, offset: i + 1 });
          } else if (
            normChars.length > 0 &&
            normChars[normChars.length - 1] === " " &&
            endMap[endMap.length - 1].node === textNode
          ) {
            endMap[endMap.length - 1].offset = i + 1;
          }
        } else {
          normChars.push(ch);
          startMap.push({ node: textNode, offset: i });
          endMap.push({ node: textNode, offset: i + 1 });
        }
      }
    }
    current = walker.nextNode();
  }

  if (normChars.length > 0 && normChars[normChars.length - 1] === " ") {
    normChars.pop();
    startMap.pop();
    endMap.pop();
  }

  return { normStr: normChars.join(""), startMap, endMap };
}

/**
 * Re-applies saved highlights cleanly to matching `.exam-highlightable` DOM nodes
 * (e.g. after F5 reload) without breaking KaTeX or double-wrapping existing marks.
 */
export function reapplySavedHighlights(
  root: HTMLElement | Document,
  highlights: HighlightItem[]
): number {
  if (typeof document === "undefined" || !root || highlights.length === 0) return 0;

  let applied = 0;
  for (const item of highlights) {
    if (!item?.id || !item?.text) continue;
    try {
      if (root.querySelector(`mark[data-hl-id="${CSS.escape(item.id)}"]`)) {
        continue;
      }

      const needle = (item.matchText ?? item.text.replace(/…$/, ""))
        .replace(/\s+/g, " ")
        .trim();
      if (!needle) continue;

      const candidates = getHighlightScopeCandidates(
        root,
        item.questionId,
        item.sectionId
      );
      const targetOccurrence =
        typeof item.matchIndex === "number" && item.matchIndex >= 0
          ? item.matchIndex
          : 0;
      const useIndexedScan = typeof item.matchIndex === "number";

      const hex = item.hex || getHighlightHex(item.color);
      let seenMatches = 0;
      let matched = false;
      for (const el of candidates) {
        const { normStr, startMap, endMap } = buildNormalizedTextIndex(
          el,
          useIndexedScan
        );
        let searchFrom = 0;
        while (searchFrom <= normStr.length) {
          const matchIdx = normStr.indexOf(needle, searchFrom);
          if (matchIdx === -1) break;

          if (seenMatches < targetOccurrence) {
            seenMatches++;
            searchFrom = matchIdx + Math.max(1, needle.length);
            continue;
          }

          const startPos = startMap[matchIdx];
          const endPos = endMap[matchIdx + needle.length - 1];
          if (startPos && endPos) {
            const range = document.createRange();
            range.setStart(startPos.node, startPos.offset);
            range.setEnd(endPos.node, endPos.offset);
            if (wrapRangeWithMark(el, range, item.id, hex)) {
              applied++;
            }
          }
          matched = true;
          break;
        }
        if (matched) break;
      }
    } catch {
      // Skip any snippet whose DOM structure cannot match safely
    }
  }

  return applied;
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
  storageKey?: string;
  containerRef?: RefObject<HTMLElement | null>;
  onHighlightsRestore?: (items: HighlightItem[]) => void;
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
  storageKey,
  containerRef,
  onHighlightsRestore,
  onToggleCollapse,
  onClose,
  onSelectColor,
  onScrollToHighlight,
  onRemoveHighlight,
  onClearAll,
}: ExamHighlighterProps) {
  const skipInitialEmptySaveRef = useRef(false);

  useEffect(() => {
    if (!storageKey || !onHighlightsRestore || highlights.length > 0) return;
    const saved = loadSavedHighlights(storageKey);
    if (saved.length > 0) {
      skipInitialEmptySaveRef.current = true;
      onHighlightsRestore(saved);
    }
    // Restore from localStorage once on mount if storageKey is provided
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storageKey]);

  useEffect(() => {
    if (!storageKey) return;
    if (skipInitialEmptySaveRef.current && highlights.length === 0) {
      skipInitialEmptySaveRef.current = false;
      return;
    }
    skipInitialEmptySaveRef.current = false;
    saveHighlights(storageKey, highlights);
  }, [storageKey, highlights]);

  useEffect(() => {
    if (typeof document === "undefined" || highlights.length === 0) return;
    const root = containerRef?.current ?? document;
    reapplySavedHighlights(root, highlights);
  }, [containerRef, highlights]);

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
                    className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full border border-slate-300 dark:border-slate-600"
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
