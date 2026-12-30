"use client";

import "katex/dist/katex.min.css";
import { Check, FileText, X } from "lucide-react";
import { normalizeShortAnswer } from "@/lib/grading";
import {
  renderLatexHtml,
  renderPlainTextWithLatex,
  renderShortAnswerLatexHtml,
} from "@/lib/latex";
import type { QuestionType } from "@/lib/types/exam";

export interface AnswerResultDisplayProps {
  type: QuestionType | string;
  options?: unknown;
  optionOrder?: string[];
  studentAnswer: unknown;
  correctAnswer?: unknown;
  /** Whether to show expected/correct answer comparison (default true when correctAnswer is defined). */
  showCorrectAnswer?: boolean;
  /** Slightly denser spacing for side-drawer views. */
  compact?: boolean;
}

/** Maps canonical option keys (e.g. "D") to the student's displayed letter ("A") when shuffled. */
export function buildMcqDisplayLabelMap(
  options: Array<{ key: string }>,
  optionOrder?: string[]
): Map<string, string> {
  const map = new Map<string, string>();
  if (!Array.isArray(optionOrder) || optionOrder.length === 0) {
    return map;
  }

  const orderedKeys: string[] = [];
  const seen = new Set<string>();
  for (const rawKey of optionOrder) {
    if (typeof rawKey !== "string") continue;
    const norm = rawKey.trim().toUpperCase();
    if (norm && !seen.has(norm)) {
      seen.add(norm);
      orderedKeys.push(norm);
    }
  }
  for (const opt of options) {
    const norm = opt.key.trim().toUpperCase();
    if (norm && !seen.has(norm)) {
      seen.add(norm);
      orderedKeys.push(norm);
    }
  }

  orderedKeys.forEach((key, idx) => {
    map.set(key, String.fromCharCode(65 + idx));
  });
  return map;
}

interface OptionLike {
  key: string;
  html: string;
  isTrue?: boolean;
}

interface EssayFileLike {
  fileName: string;
  url: string;
}

function parseOptionItems(options: unknown): OptionLike[] {
  if (!Array.isArray(options)) return [];
  const out: OptionLike[] = [];
  for (const item of options) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const key = typeof rec.key === "string" ? rec.key.trim() : "";
    if (!key) continue;
    const html = typeof rec.html === "string" ? rec.html : "";
    const isTrue = typeof rec.isTrue === "boolean" ? rec.isTrue : undefined;
    out.push({ key, html, isTrue });
  }
  return out;
}

function extractMcqKey(raw: unknown): string {
  if (typeof raw === "string") return raw.trim().toUpperCase();
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    const obj = raw as Record<string, unknown>;
    const candidate = obj.selected ?? obj.key ?? obj.answer ?? "";
    return typeof candidate === "string" || typeof candidate === "number"
      ? String(candidate).trim().toUpperCase()
      : "";
  }
  return "";
}

function extractTrueFalseMap(raw: unknown): Record<string, boolean> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const obj = raw as Record<string, unknown>;
  const target =
    obj.answers && typeof obj.answers === "object" && !Array.isArray(obj.answers)
      ? (obj.answers as Record<string, unknown>)
      : obj;

  const out: Record<string, boolean> = {};
  for (const [k, v] of Object.entries(target)) {
    if (typeof v === "boolean") {
      out[k.trim().toLowerCase()] = v;
    }
  }
  return out;
}

function resolveExpectedTrueFalse(
  correctAnswer: unknown,
  options: OptionLike[]
): Record<string, boolean> {
  const fromCorrect = extractTrueFalseMap(correctAnswer);
  if (Object.keys(fromCorrect).length > 0) return fromCorrect;

  const fromOptions: Record<string, boolean> = {};
  for (const opt of options) {
    if (typeof opt.isTrue === "boolean") {
      fromOptions[opt.key.toLowerCase()] = opt.isTrue;
    }
  }
  return fromOptions;
}

function extractShortAnswerText(raw: unknown): string {
  if (raw === null || raw === undefined) return "";
  if (typeof raw === "string") return raw;
  if (typeof raw === "number" || typeof raw === "boolean") return String(raw);
  if (typeof raw === "object" && !Array.isArray(raw)) {
    const rec = raw as Record<string, unknown>;
    if (typeof rec.text === "string" || typeof rec.text === "number") {
      return String(rec.text);
    }
    if (typeof rec.answer === "string" || typeof rec.answer === "number") {
      return String(rec.answer);
    }
  }
  return "";
}

function extractShortAnswerVariants(raw: unknown): string[] {
  if (raw === null || raw === undefined) return [];
  if (Array.isArray(raw)) {
    return raw.map((v) => String(v).trim()).filter(Boolean);
  }
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
      try {
        const parsed = JSON.parse(trimmed) as unknown;
        if (Array.isArray(parsed)) {
          return parsed.map((v) => String(v).trim()).filter(Boolean);
        }
      } catch {
        // fall through to plain string / pipe-delimited parsing
      }
    }
    if (trimmed.includes("|")) {
      return trimmed
        .split("|")
        .map((s) => s.trim())
        .filter(Boolean);
    }
    return [trimmed];
  }
  if (typeof raw === "number") return [String(raw)];
  return [];
}

function extractEssayPayload(raw: unknown): {
  text: string;
  files: EssayFileLike[];
} {
  if (raw === null || raw === undefined) return { text: "", files: [] };
  if (typeof raw === "string") return { text: raw, files: [] };
  if (typeof raw !== "object" || Array.isArray(raw)) {
    return { text: "", files: [] };
  }

  const rec = raw as Record<string, unknown>;
  const text = typeof rec.text === "string" ? rec.text : "";
  const rawFiles = Array.isArray(rec.files) ? rec.files : [];
  const files: EssayFileLike[] = [];

  for (const item of rawFiles) {
    if (!item || typeof item !== "object") continue;
    const f = item as Record<string, unknown>;
    const fileName =
      typeof f.fileName === "string" && f.fileName.trim()
        ? f.fileName.trim()
        : typeof f.name === "string" && f.name.trim()
          ? f.name.trim()
          : "Tệp đính kèm";
    const url =
      typeof f.url === "string" && f.url.trim()
        ? f.url.trim()
        : typeof f.key === "string" && f.key.trim()
          ? `/api/files/${f.key.split("/").map(encodeURIComponent).join("/")}`
          : "";
    if (url) {
      files.push({ fileName, url });
    }
  }

  return { text, files };
}

function LatexText({
  text,
  className = "",
}: {
  text: string;
  className?: string;
}) {
  if (
    text.includes("$") ||
    text.includes("\\(") ||
    text.includes("\\[") ||
    text.includes('class="katex"') ||
    text.includes("class='katex'")
  ) {
    return (
      <span
        className={className}
        dangerouslySetInnerHTML={{ __html: renderPlainTextWithLatex(text) }}
      />
    );
  }
  return <span className={className}>{text}</span>;
}

function ShortAnswerLatex({ text }: { text: string }) {
  return (
    <span
      className="leading-normal"
      dangerouslySetInnerHTML={{ __html: renderShortAnswerLatexHtml(text) }}
    />
  );
}

export function AnswerResultDisplay({
  type,
  options,
  optionOrder,
  studentAnswer,
  correctAnswer,
  showCorrectAnswer,
  compact = false,
}: AnswerResultDisplayProps) {
  const canShowExpected = showCorrectAnswer ?? correctAnswer !== undefined;
  const parsedOptions = parseOptionItems(options);
  const padClass = compact ? "p-2.5 text-xs" : "p-3 text-xs sm:text-sm";

  if (type === "MCQ") {
    const optionMap = new Map(
      parsedOptions.map((o) => [o.key.toUpperCase(), o.html])
    );
    const labelMap = buildMcqDisplayLabelMap(parsedOptions, optionOrder);
    const chosenKey = extractMcqKey(studentAnswer);
    const expectedKey = canShowExpected ? extractMcqKey(correctAnswer) : "";
    const chosenLabel = chosenKey ? labelMap.get(chosenKey) ?? chosenKey : "";
    const expectedLabel = expectedKey ? labelMap.get(expectedKey) ?? expectedKey : "";
    const chosenHtml = chosenKey ? optionMap.get(chosenKey) ?? "" : "";
    const expectedHtml = expectedKey ? optionMap.get(expectedKey) ?? "" : "";
    const hasComparison = Boolean(expectedKey);
    const isMatch = hasComparison && chosenKey === expectedKey;

    return (
      <div className={`mt-3 grid gap-2 rounded-lg bg-slate-50 dark:bg-slate-800/60 ${padClass} ${hasComparison && !isMatch ? "sm:grid-cols-2" : ""}`}>
        <div className="min-w-0">
          <div className="mb-1 font-semibold text-slate-600 dark:text-slate-300">Bài làm:</div>
          {chosenKey ? (
            <div className="flex items-start gap-2">
              <span
                className={`inline-flex h-6 min-w-6 shrink-0 items-center justify-center rounded-md border px-1.5 font-bold ${
                  hasComparison
                    ? isMatch
                      ? "border-emerald-300 bg-emerald-100 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                      : "border-rose-300 bg-rose-100 text-rose-800 dark:border-rose-700 dark:bg-rose-950/60 dark:text-rose-300"
                    : "border-blue-300 bg-blue-100 text-blue-800 dark:border-blue-700 dark:bg-blue-950/60 dark:text-blue-300"
                }`}
              >
                {chosenLabel}
              </span>
              {chosenHtml.trim() && chosenHtml.trim() !== chosenKey && (
                <div
                  className="min-w-0 flex-1 leading-relaxed text-slate-800 dark:text-slate-200 [&_p]:m-0 [&_p]:inline"
                  dangerouslySetInnerHTML={{ __html: renderLatexHtml(chosenHtml) }}
                />
              )}
            </div>
          ) : (
            <span className="italic text-slate-400">Chưa trả lời</span>
          )}
        </div>

        {hasComparison && !isMatch && (
          <div className="min-w-0">
            <div className="mb-1 font-semibold text-emerald-700 dark:text-emerald-300">Đáp án đúng:</div>
            <div className="flex items-start gap-2">
              <span className="inline-flex h-6 min-w-6 shrink-0 items-center justify-center rounded-md border border-emerald-300 bg-emerald-100 px-1.5 font-bold text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                {expectedLabel}
              </span>
              {expectedHtml.trim() && expectedHtml.trim() !== expectedKey && (
                <div
                  className="min-w-0 flex-1 leading-relaxed text-emerald-900 dark:text-emerald-200 [&_p]:m-0 [&_p]:inline"
                  dangerouslySetInnerHTML={{ __html: renderLatexHtml(expectedHtml) }}
                />
              )}
            </div>
          </div>
        )}
      </div>
    );
  }

  if (type === "TRUE_FALSE") {
    const studentMap = extractTrueFalseMap(studentAnswer);
    const expectedMap = canShowExpected
      ? resolveExpectedTrueFalse(correctAnswer, parsedOptions)
      : {};
    const hasExpected = Object.keys(expectedMap).length > 0;

    const subItems: Array<{ key: string; html: string }> =
      parsedOptions.length > 0
        ? parsedOptions.map((o) => ({ key: o.key, html: o.html }))
        : Array.from(
            new Set([
              ...Object.keys(expectedMap),
              ...Object.keys(studentMap),
              ...(Object.keys(expectedMap).length === 0 &&
              Object.keys(studentMap).length === 0
                ? ["a", "b", "c", "d"]
                : []),
            ])
          ).map((k) => ({ key: k, html: "" }));

    return (
      <div className={`mt-3 space-y-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 ${padClass}`}>
        {subItems.map((sub) => {
          const normKey = sub.key.toLowerCase();
          const studentChoice = studentMap[normKey];
          const expectedChoice = hasExpected ? expectedMap[normKey] : undefined;
          const hasRightWrong = typeof expectedChoice === "boolean";
          const isSubCorrect =
            hasRightWrong &&
            typeof studentChoice === "boolean" &&
            studentChoice === expectedChoice;

          return (
            <div
              key={sub.key}
              className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200/80 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-900"
            >
              <div className="flex min-w-0 flex-1 items-start gap-1.5">
                <span className="shrink-0 font-semibold text-slate-700 dark:text-slate-300">
                  {sub.key})
                </span>
                {sub.html.trim() ? (
                  <div
                    className="min-w-0 flex-1 leading-relaxed text-slate-800 dark:text-slate-200 [&_p]:m-0 [&_p]:inline"
                    dangerouslySetInnerHTML={{ __html: renderLatexHtml(sub.html) }}
                  />
                ) : (
                  <span className="text-slate-500 dark:text-slate-400">Ý {sub.key}</span>
                )}
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                {([
                  { val: true, label: "Đúng" },
                  { val: false, label: "Sai" },
                ] as const).map((cell) => {
                  const isSelected = studentChoice === cell.val;
                  const isExpected = hasRightWrong && expectedChoice === cell.val;

                  // When student answered correctly, highlight only their right choice without extra answer label.
                  const showAnswerInCell = !isSubCorrect && isExpected;

                  let cellCls =
                    "border-slate-200 bg-slate-50 text-slate-400 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-500";
                  if (hasRightWrong) {
                    if (isSelected && isExpected) {
                      cellCls =
                        "border-emerald-500 bg-emerald-600 text-white";
                    } else if (isSelected && !isExpected) {
                      cellCls =
                        "border-rose-400 bg-rose-100 text-rose-800 dark:border-rose-700 dark:bg-rose-950/60 dark:text-rose-300";
                    } else if (showAnswerInCell) {
                      cellCls =
                        "border-emerald-400 bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200 dark:border-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 dark:ring-emerald-800";
                    }
                  } else if (isSelected) {
                    cellCls =
                      cell.val
                        ? "border-blue-300 bg-blue-100 text-blue-800 dark:border-blue-700 dark:bg-blue-950/60 dark:text-blue-300"
                        : "border-slate-400 bg-slate-200 text-slate-800 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-200";
                  }

                  return (
                    <span
                      key={cell.label}
                      className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-semibold ${cellCls}`}
                    >
                      {((hasRightWrong && isSelected && isExpected) ||
                        showAnswerInCell) && <Check className="h-3 w-3" />}
                      {hasRightWrong && isSelected && !isExpected && (
                        <X className="h-3 w-3" />
                      )}
                      <span>{cell.label}</span>
                    </span>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  if (type === "ESSAY") {
    const { text, files } = extractEssayPayload(studentAnswer);
    const expectedVariants = canShowExpected
      ? extractShortAnswerVariants(correctAnswer)
      : [];
    const hasContent = Boolean(text.trim() || files.length > 0);

    return (
      <div className={`mt-3 space-y-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 ${padClass}`}>
        <div>
          <div className="mb-1 font-semibold text-slate-600 dark:text-slate-300">Bài làm tự luận:</div>
          {!hasContent ? (
            <span className="italic text-slate-400 dark:text-slate-500">Chưa trả lời</span>
          ) : (
            <div className="space-y-2">
              {text.trim() && (
                <div className="rounded-md border border-slate-200 bg-white px-3 py-2 leading-relaxed whitespace-pre-wrap text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
                  <LatexText text={text} />
                </div>
              )}
              {files.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {files.map((file, idx) => (
                    <a
                      key={`${file.url}-${idx}`}
                      href={file.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700 hover:bg-blue-100 dark:border-sky-500/30 dark:bg-sky-950/50 dark:text-sky-300 dark:hover:bg-sky-900/60"
                    >
                      <FileText className="h-3.5 w-3.5 shrink-0" />
                      <span className="max-w-[220px] truncate">{file.fileName}</span>
                    </a>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {expectedVariants.length > 0 && (
          <div>
            <div className="mb-1 font-semibold text-emerald-700 dark:text-emerald-300">
              Gợi ý / Đáp án:
            </div>
            <div className="rounded-md border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-emerald-900 dark:border-emerald-700/60 dark:bg-emerald-950/45 dark:text-emerald-100">
              {expectedVariants.map((v, i) => (
                <div key={i}>
                  <LatexText text={v} />
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  // SHORT_ANSWER and any fallback text-based question type
  const studentText = extractShortAnswerText(studentAnswer);
  const acceptedVariants = canShowExpected
    ? extractShortAnswerVariants(correctAnswer)
    : [];
  const normalizedStudent = normalizeShortAnswer(studentText);
  const isShortMatch =
    acceptedVariants.length > 0 &&
    normalizedStudent.length > 0 &&
    acceptedVariants.some(
      (variant) => normalizeShortAnswer(variant) === normalizedStudent
    );

  return (
    <div
      className={`mt-3 grid gap-2 rounded-lg bg-slate-50 dark:bg-slate-800/60 ${padClass} ${
        acceptedVariants.length > 0 && !isShortMatch ? "sm:grid-cols-2" : ""
      }`}
    >
      <div className="min-w-0">
        <div className="mb-1 font-semibold text-slate-600 dark:text-slate-300">Bài làm:</div>
        {studentText.trim() ? (
          <div
            className={`inline-flex max-w-full items-center gap-1.5 rounded-md border px-2.5 py-1.5 font-medium leading-normal ${
              isShortMatch
                ? "border-emerald-300 bg-emerald-100 text-emerald-900 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                : acceptedVariants.length > 0
                  ? "border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-700 dark:bg-rose-950/60 dark:text-rose-300"
                  : "border-slate-200 bg-white text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            }`}
          >
            {isShortMatch && <Check className="h-3.5 w-3.5 shrink-0 text-emerald-700 dark:text-emerald-400" />}
            <ShortAnswerLatex text={studentText} />
          </div>
        ) : (
          <span className="italic text-slate-400">Chưa trả lời</span>
        )}
      </div>

      {acceptedVariants.length > 0 && !isShortMatch && (
        <div className="min-w-0">
          <div className="mb-1 font-semibold text-emerald-700 dark:text-emerald-300">
            Đáp án chấp nhận:
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {acceptedVariants.map((variant, idx) => (
              <span
                key={`${variant}-${idx}`}
                className="inline-flex items-center rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 font-medium leading-normal text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"
              >
                <ShortAnswerLatex text={variant} />
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default AnswerResultDisplay;
