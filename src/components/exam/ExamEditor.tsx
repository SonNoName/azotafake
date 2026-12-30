"use client";

import { useMemo, useState } from "react";
import "katex/dist/katex.min.css";
import { BulkQuestionGenerator } from "@/components/exam/BulkQuestionGenerator";
import { ScoringConfigPanel } from "@/components/exam/ScoringConfigPanel";
import { parseShortAnswerVariants } from "@/lib/grading";
import { renderLatexHtml } from "@/lib/latex";
import type {
  ExamScoringConfig,
  McqOptionItem,
  ParsedQuestion,
  ParsedSection,
  QuestionType,
  TrueFalseSubItem,
} from "@/lib/types/exam";

interface Props {
  sections: ParsedSection[];
  questions: ParsedQuestion[];
  scoringConfig: ExamScoringConfig;
  onSectionsChange: (sections: ParsedSection[]) => void;
  onQuestionsChange: (questions: ParsedQuestion[]) => void;
  onScoringConfigChange: (config: ExamScoringConfig) => void;
  readOnly?: boolean;
}

const MCQ_KEYS = ["A", "B", "C", "D", "E", "F", "G", "H"];
const TF_KEYS = ["a", "b", "c", "d", "e", "f", "g", "h"];

const TYPE_LABELS: Partial<Record<QuestionType, string>> = {
  MCQ: "Trắc nghiệm",
  TRUE_FALSE: "Đúng/Sai",
  SHORT_ANSWER: "Trả lời ngắn",
};

function MathPreview({ html, className = "" }: { html: string; className?: string }) {
  const rendered = useMemo(() => renderLatexHtml(html), [html]);
  if (!html) return null;
  return (
    <div
      className={`text-sm leading-relaxed text-slate-800 dark:text-slate-100 [&_img]:my-2 [&_img]:max-h-56 [&_img]:rounded ${className}`}
      dangerouslySetInnerHTML={{ __html: rendered }}
    />
  );
}

export function ExamEditor({
  sections,
  questions,
  scoringConfig,
  onSectionsChange,
  onQuestionsChange,
  onScoringConfigChange,
  readOnly = false,
}: Props) {
  const [showPreview, setShowPreview] = useState(true);
  const [newSectionTitle, setNewSectionTitle] = useState("");

  const maxTfItems = useMemo(() => {
    let max = 4;
    for (const q of questions) {
      if (q.type === "TRUE_FALSE" && Array.isArray(q.options)) {
        max = Math.max(max, q.options.length);
      }
    }
    return max;
  }, [questions]);

  const updateQuestion = (index: number, patch: Partial<ParsedQuestion>) => {
    const next = [...questions];
    next[index] = { ...next[index], ...patch };
    onQuestionsChange(next);
  };

  const removeQuestion = (index: number) => {
    const next = questions
      .filter((_, i) => i !== index)
      .map((q, i) => ({ ...q, orderIndex: i }));
    onQuestionsChange(next);
  };

  const moveQuestion = (index: number, delta: number) => {
    const target = index + delta;
    if (target < 0 || target >= questions.length) return;
    const next = [...questions];
    [next[index], next[target]] = [next[target], next[index]];
    onQuestionsChange(next.map((q, i) => ({ ...q, orderIndex: i })));
  };

  const addSection = () => {
    const title = newSectionTitle.trim();
    if (!title) return;
    const tempId = `sec_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    onSectionsChange([
      ...sections,
      {
        tempId,
        title,
        passageHtml: null,
        keepTogether: true,
        orderIndex: sections.length,
      },
    ]);
    setNewSectionTitle("");
  };

  const updateSection = (idx: number, patch: Partial<ParsedSection>) => {
    const next = [...sections];
    next[idx] = { ...next[idx], ...patch };
    onSectionsChange(next);
  };

  const removeSection = (idx: number) => {
    const removedId = sections[idx].tempId;
    onSectionsChange(
      sections
        .filter((_, i) => i !== idx)
        .map((s, i) => ({ ...s, orderIndex: i }))
    );
    onQuestionsChange(
      questions.map((q) =>
        q.sectionTempId === removedId ? { ...q, sectionTempId: null } : q
      )
    );
  };

  return (
    <div className="space-y-6">
      {!readOnly && (
        <ScoringConfigPanel
          questions={questions}
          config={scoringConfig}
          onConfigChange={onScoringConfigChange}
          onQuestionsChange={onQuestionsChange}
          tfSubItemCount={maxTfItems}
        />
      )}

      {!readOnly && (
        <BulkQuestionGenerator questions={questions} onChange={onQuestionsChange} />
      )}

      {/* Section Manager */}
      <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">Phần / Nhóm câu hỏi ({sections.length})</h3>
          {!readOnly && (
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                placeholder="Tên phần mới (vd: Phần I. Đọc hiểu)"
                className="min-w-0 rounded border border-slate-300 bg-white px-2 py-1 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                value={newSectionTitle}
                onChange={(e) => setNewSectionTitle(e.target.value)}
              />
              <button
                type="button"
                onClick={addSection}
                className="rounded bg-slate-800 px-3 py-1 text-sm text-white hover:bg-slate-700 dark:bg-slate-700 dark:hover:bg-slate-600"
              >
                Thêm phần
              </button>
            </div>
          )}
        </div>
        {sections.length > 0 && (
          <div className="space-y-2">
            {sections.map((sec, idx) => (
              <div key={sec.tempId} className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800/60">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    disabled={readOnly}
                    className="min-w-0 flex-1 rounded border border-slate-300 bg-white px-2 py-1 text-sm font-medium text-slate-900 disabled:opacity-75 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    value={sec.title}
                    onChange={(e) => updateSection(idx, { title: e.target.value })}
                  />
                  <label className="flex items-center gap-1.5 text-xs text-slate-700 dark:text-slate-300">
                    <input
                      type="checkbox"
                      disabled={readOnly}
                      checked={sec.keepTogether}
                      onChange={(e) => updateSection(idx, { keepTogether: e.target.checked })}
                    />
                    Giữ liền mạch khi trộn đề
                  </label>
                  {!readOnly && (
                    <button
                      type="button"
                      onClick={() => removeSection(idx)}
                      className="text-xs text-red-600 hover:underline dark:text-red-400"
                    >
                      Xóa phần
                    </button>
                  )}
                </div>
                <textarea
                  rows={2}
                  disabled={readOnly}
                  placeholder="Đoạn văn / ngữ liệu chung của phần (tùy chọn, hỗ trợ $LaTeX$)"
                  className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 disabled:opacity-75 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  value={sec.passageHtml ?? ""}
                  onChange={(e) => updateSection(idx, { passageHtml: e.target.value || null })}
                />
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Questions List */}
      <div className="flex items-center justify-between">
        <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">Danh sách câu hỏi ({questions.length} câu)</h3>
        <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
          <input
            type="checkbox"
            checked={showPreview}
            onChange={(e) => setShowPreview(e.target.checked)}
          />
          Hiển thị xem trước KaTeX / HTML
        </label>
      </div>

      {questions.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400">
          Chưa có câu hỏi nào. Dùng công cụ &ldquo;Thêm câu hỏi&rdquo; phía trên hoặc tải lên tệp Word/PDF.
        </div>
      ) : (
        <div className="space-y-4">
          {questions.map((q, idx) => (
            <article key={q.tempId} className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-700 dark:bg-slate-900">
              <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 pb-2 dark:border-slate-800">
                <span className="rounded bg-blue-50 px-2 py-0.5 text-sm font-semibold text-blue-700 dark:bg-sky-950/60 dark:text-sky-300">
                  Câu {idx + 1}
                </span>
                <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                  {TYPE_LABELS[q.type] ?? "Trả lời ngắn"}
                </span>
                {sections.length > 0 && (
                  <select
                    disabled={readOnly}
                    className="min-w-0 max-w-full rounded border border-slate-300 bg-white px-2 py-0.5 text-xs text-slate-900 disabled:opacity-75 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    value={q.sectionTempId ?? ""}
                    onChange={(e) =>
                      updateQuestion(idx, { sectionTempId: e.target.value || null })
                    }
                  >
                    <option value="">Không thuộc phần</option>
                    {sections.map((s) => (
                      <option key={s.tempId} value={s.tempId}>
                        {s.title}
                      </option>
                    ))}
                  </select>
                )}
                <label className="ml-auto flex items-center gap-1 text-xs font-medium text-slate-700 dark:text-slate-300">
                  Điểm:
                  <input
                    type="number"
                    min={0}
                    step="0.05"
                    disabled={readOnly}
                    className="w-20 rounded border border-slate-300 bg-white px-2 py-0.5 text-sm text-slate-900 disabled:opacity-75 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    value={q.points}
                    onChange={(e) =>
                      updateQuestion(idx, { points: Math.max(0, Number(e.target.value) || 0) })
                    }
                  />
                </label>
                {!readOnly && (
                  <>
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveQuestion(idx, -1)}
                      className="rounded border border-slate-300 px-2 py-0.5 text-xs text-slate-700 disabled:opacity-30 dark:border-slate-700 dark:text-slate-200"
                      title="Lên"
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      disabled={idx === questions.length - 1}
                      onClick={() => moveQuestion(idx, 1)}
                      className="rounded border border-slate-300 px-2 py-0.5 text-xs text-slate-700 disabled:opacity-30 dark:border-slate-700 dark:text-slate-200"
                      title="Xuống"
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      onClick={() => removeQuestion(idx)}
                      className="rounded border border-red-200 px-2 py-0.5 text-xs text-red-600 hover:bg-red-50 dark:border-red-800/70 dark:text-red-400 dark:hover:bg-red-950/40"
                    >
                      Xóa
                    </button>
                  </>
                )}
              </div>

              {/* Prompt */}
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Nội dung câu hỏi (hỗ trợ HTML &amp; $LaTeX$)
                </label>
                <textarea
                  rows={2}
                  disabled={readOnly}
                  className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 disabled:opacity-75 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  value={q.promptHtml}
                  onChange={(e) => updateQuestion(idx, { promptHtml: e.target.value })}
                />
                {showPreview && (
                  <div className="rounded bg-slate-50 px-3 py-2 dark:bg-slate-800/60">
                    <MathPreview html={q.promptHtml} />
                  </div>
                )}
              </div>

              {/* Type-specific answer / options */}
              {q.type === "MCQ" && (() => {
                const mcqOpts = (q.options as McqOptionItem[]) || [];
                const validMcqKeys = new Set(mcqOpts.map((o) => o.key.toUpperCase()));
                const currentMcqAns =
                  typeof q.correctAnswer === "string"
                    ? q.correctAnswer.trim().toUpperCase()
                    : "";
                const needsMcqAnswer = !currentMcqAns || !validMcqKeys.has(currentMcqAns);
                return (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                        Đáp án trắc nghiệm (chọn đáp án đúng, bấm # để cố định vị trí khi đảo đáp án)
                      </span>
                      {needsMcqAnswer && (
                        <span className="rounded bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-950/60 dark:text-amber-200">
                          Cần chọn đáp án đúng
                        </span>
                      )}
                    </div>
                    {!readOnly && (
                      <div className="flex gap-2">
                        {mcqOpts.length < 8 && (
                          <button
                            type="button"
                            onClick={() => {
                              const nextKey = MCQ_KEYS[mcqOpts.length];
                              if (!nextKey) return;
                              updateQuestion(idx, {
                                options: [...mcqOpts, { key: nextKey, html: "", locked: false }],
                              });
                            }}
                            className="text-xs text-blue-600 hover:underline dark:text-sky-300"
                          >
                            + Thêm lựa chọn
                          </button>
                        )}
                        {mcqOpts.length > 2 && (
                          <button
                            type="button"
                            onClick={() => {
                              const cur = mcqOpts.slice(0, -1);
                              const validKeys = new Set(cur.map((o) => o.key.toUpperCase()));
                              const curAns =
                                typeof q.correctAnswer === "string"
                                  ? q.correctAnswer.trim().toUpperCase()
                                  : "";
                              updateQuestion(idx, {
                                options: cur,
                                correctAnswer:
                                  curAns && validKeys.has(curAns)
                                    ? q.correctAnswer
                                    : "",
                              });
                            }}
                            className="text-xs text-slate-500 hover:underline dark:text-slate-400"
                          >
                            − Bớt lựa chọn
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    {mcqOpts.map((opt, oIdx) => {
                      const isCorrect =
                        currentMcqAns.length > 0 &&
                        currentMcqAns === opt.key.toUpperCase();
                      return (
                        <div key={opt.key} className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <input
                              type="radio"
                              name={`mcq-key-${q.tempId}`}
                              disabled={readOnly}
                              checked={isCorrect}
                              onChange={() => updateQuestion(idx, { correctAnswer: opt.key })}
                              title="Chọn làm đáp án đúng"
                            />
                            <span
                              className={`w-6 shrink-0 text-center text-sm font-bold ${
                                isCorrect ? "text-emerald-700 dark:text-emerald-400" : "text-slate-700 dark:text-slate-300"
                              }`}
                            >
                              {opt.key}.
                            </span>
                            <input
                              type="text"
                              disabled={readOnly}
                              className="min-w-0 flex-1 basis-44 rounded border border-slate-300 bg-white px-2 py-1 text-sm text-slate-900 disabled:opacity-75 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                              placeholder={`Nội dung đáp án ${opt.key}`}
                              value={opt.html}
                              onChange={(e) => {
                                const opts = [...mcqOpts];
                                opts[oIdx] = { ...opt, html: e.target.value };
                                updateQuestion(idx, { options: opts });
                              }}
                            />
                            <button
                              type="button"
                              disabled={readOnly}
                              onClick={() => {
                                const opts = [...mcqOpts];
                                opts[oIdx] = { ...opt, locked: !opt.locked };
                                updateQuestion(idx, { options: opts });
                              }}
                              className={`shrink-0 rounded border px-2 py-1 text-xs font-semibold disabled:opacity-60 ${
                                opt.locked
                                  ? "border-amber-400 bg-amber-50 text-amber-800 dark:border-amber-500/60 dark:bg-amber-950/50 dark:text-amber-200"
                                  : "border-slate-200 text-slate-500 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800"
                              }`}
                              title="Cố định vị trí đáp án (#)"
                            >
                              #{opt.locked ? " Khóa" : ""}
                            </button>
                          </div>
                          {showPreview && opt.html && (
                            <div className="ml-8 sm:ml-12">
                              <MathPreview html={opt.html} className="text-xs text-slate-600 dark:text-slate-300" />
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
                );
              })()}

              {q.type === "TRUE_FALSE" && (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-600 dark:text-slate-300">Các mệnh đề Đúng/Sai</span>
                    {!readOnly && (
                      <div className="flex gap-2">
                        {Array.isArray(q.options) && q.options.length < 8 && (
                          <button
                            type="button"
                            onClick={() => {
                              const cur = (q.options as TrueFalseSubItem[]) || [];
                              const nextKey = TF_KEYS[cur.length];
                              if (!nextKey) return;
                              const nextOpts = [...cur, { key: nextKey, html: "", isTrue: true }];
                              const nextAns = {
                                ...((q.correctAnswer as Record<string, boolean>) || {}),
                                [nextKey]: true,
                              };
                              updateQuestion(idx, { options: nextOpts, correctAnswer: nextAns });
                            }}
                            className="text-xs text-blue-600 hover:underline dark:text-sky-300"
                          >
                            + Thêm ý
                          </button>
                        )}
                        {Array.isArray(q.options) && q.options.length > 1 && (
                          <button
                            type="button"
                            onClick={() => {
                              const cur = (q.options as TrueFalseSubItem[]) || [];
                              const removed = cur[cur.length - 1];
                              const nextOpts = cur.slice(0, -1);
                              const nextAns = { ...((q.correctAnswer as Record<string, boolean>) || {}) };
                              if (removed) delete nextAns[removed.key];
                              updateQuestion(idx, { options: nextOpts, correctAnswer: nextAns });
                            }}
                            className="text-xs text-slate-500 hover:underline dark:text-slate-400"
                          >
                            − Bớt ý
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    {((q.options as TrueFalseSubItem[]) || []).map((item, sIdx) => {
                      const ansMap =
                        q.correctAnswer && typeof q.correctAnswer === "object" && !Array.isArray(q.correctAnswer)
                          ? (q.correctAnswer as Record<string, boolean>)
                          : {};
                      const isTrue = ansMap[item.key] ?? item.isTrue;
                      const setSubVal = (val: boolean) => {
                        if (readOnly) return;
                        const nextOpts = [...((q.options as TrueFalseSubItem[]) || [])];
                        nextOpts[sIdx] = { ...item, isTrue: val };
                        updateQuestion(idx, {
                          options: nextOpts,
                          correctAnswer: { ...ansMap, [item.key]: val },
                        });
                      };
                      return (
                        <div key={item.key} className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="w-6 shrink-0 text-center text-sm font-semibold text-slate-700 dark:text-slate-300">{item.key})</span>
                            <input
                              type="text"
                              disabled={readOnly}
                              className="min-w-0 flex-1 basis-44 rounded border border-slate-300 bg-white px-2 py-1 text-sm text-slate-900 disabled:opacity-75 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                              placeholder={`Nội dung ý ${item.key}`}
                              value={item.html}
                              onChange={(e) => {
                                const nextOpts = [...((q.options as TrueFalseSubItem[]) || [])];
                                nextOpts[sIdx] = { ...item, html: e.target.value };
                                updateQuestion(idx, { options: nextOpts });
                              }}
                            />
                            <div className="flex shrink-0 overflow-hidden rounded border border-slate-300 text-xs font-medium dark:border-slate-700">
                              <button
                                type="button"
                                disabled={readOnly}
                                onClick={() => setSubVal(true)}
                                className={`px-2.5 py-1 disabled:opacity-75 ${
                                  isTrue ? "bg-emerald-600 text-white" : "bg-white text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                                }`}
                              >
                                Đúng
                              </button>
                              <button
                                type="button"
                                disabled={readOnly}
                                onClick={() => setSubVal(false)}
                                className={`px-2.5 py-1 disabled:opacity-75 ${
                                  !isTrue ? "bg-rose-600 text-white" : "bg-white text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                                }`}
                              >
                                Sai
                              </button>
                            </div>
                          </div>
                          {showPreview && item.html && (
                            <div className="ml-8">
                              <MathPreview html={item.html} className="text-xs text-slate-600 dark:text-slate-300" />
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {q.type === "SHORT_ANSWER" && (() => {
                const rawDisplay = Array.isArray(q.correctAnswer)
                  ? q.correctAnswer.join(" | ")
                  : typeof q.correctAnswer === "string"
                    ? q.correctAnswer
                    : "";
                const variants = parseShortAnswerVariants(rawDisplay);
                return (
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Đáp án chấp nhận (ngăn cách bằng dấu | nếu có nhiều đáp án, vd: -1.25 | -5/4 — chỉ dùng dấu chấm . cho số thập phân)
                  </label>
                  <input
                    type="text"
                    disabled={readOnly}
                    className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 disabled:opacity-75 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    value={rawDisplay}
                    onChange={(e) => {
                      updateQuestion(idx, { correctAnswer: e.target.value });
                    }}
                    onBlur={(e) => {
                      const parsed = parseShortAnswerVariants(e.target.value);
                      updateQuestion(idx, { correctAnswer: parsed });
                    }}
                  />
                  {variants.length > 0 ? (
                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      <span className="text-slate-500 dark:text-slate-400">
                        Đã nhận diện {variants.length} đáp án:
                      </span>
                      {variants.map((v, vIdx) => (
                        <span
                          key={`${v}-${vIdx}`}
                          className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-mono text-xs text-emerald-800 dark:border-emerald-700/60 dark:bg-emerald-950/50 dark:text-emerald-200"
                        >
                          {v}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <div className="text-xs text-amber-700 dark:text-amber-300">
                      Cần nhập ít nhất 1 đáp án đúng trước khi xuất bản.
                    </div>
                  )}
                </div>
                );
              })()}

              {/* Explanation */}
              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Lời giải / Hướng dẫn chi tiết (tùy chọn)
                </label>
                <textarea
                  rows={2}
                  disabled={readOnly}
                  className="w-full rounded border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-900 disabled:opacity-75 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  placeholder="Nhập lời giải..."
                  value={q.explanationHtml ?? ""}
                  onChange={(e) =>
                    updateQuestion(idx, { explanationHtml: e.target.value || null })
                  }
                />
                {showPreview && q.explanationHtml && (
                  <div className="rounded bg-emerald-50/50 px-3 py-1.5 dark:bg-emerald-950/40">
                    <MathPreview html={q.explanationHtml} className="text-xs text-emerald-900 dark:text-emerald-200" />
                  </div>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

export default ExamEditor;
