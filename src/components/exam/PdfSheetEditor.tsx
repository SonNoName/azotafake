"use client";

import { useMemo } from "react";
import { BulkQuestionGenerator } from "@/components/exam/BulkQuestionGenerator";
import { ScoringConfigPanel } from "@/components/exam/ScoringConfigPanel";
import type {
  ExamScoringConfig,
  McqOptionItem,
  ParsedQuestion,
  QuestionType,
  TrueFalseSubItem,
} from "@/lib/types/exam";

interface Props {
  sourceFileKey: string | null;
  questions: ParsedQuestion[];
  scoringConfig: ExamScoringConfig;
  onQuestionsChange: (questions: ParsedQuestion[]) => void;
  onScoringConfigChange: (config: ExamScoringConfig) => void;
  onReplacePdf?: (file: File) => Promise<void>;
  uploadingPdf?: boolean;
}

const TYPE_SHORT: Partial<Record<QuestionType, string>> = {
  MCQ: "TN",
  TRUE_FALSE: "Đ/S",
  SHORT_ANSWER: "TLN",
};

function buildFileUrl(key: string): string {
  return `/api/files/${key.split("/").map(encodeURIComponent).join("/")}`;
}

export function PdfSheetEditor({
  sourceFileKey,
  questions,
  scoringConfig,
  onQuestionsChange,
  onScoringConfigChange,
  onReplacePdf,
  uploadingPdf = false,
}: Props) {
  const maxTfItems = useMemo(() => {
    let max = 4;
    for (const q of questions) {
      if (q.type === "TRUE_FALSE" && Array.isArray(q.options)) {
        max = Math.max(max, q.options.length);
      }
    }
    return max;
  }, [questions]);

  const updateQuestion = (idx: number, patch: Partial<ParsedQuestion>) => {
    const next = [...questions];
    next[idx] = { ...next[idx], ...patch };
    onQuestionsChange(next);
  };

  const removeQuestion = (idx: number) => {
    onQuestionsChange(
      questions
        .filter((_, i) => i !== idx)
        .map((q, i) => ({ ...q, orderIndex: i }))
    );
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      {/* Left pane: Original PDF preview */}
      <div className="flex flex-col rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900 lg:sticky lg:top-4 lg:h-[85vh]">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2 dark:border-slate-700">
          <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">Đề PDF nguyên bản</h3>
          {onReplacePdf && (
            <label className="cursor-pointer rounded border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800">
              {uploadingPdf ? "Đang tải lên..." : "Đổi tệp PDF"}
              <input
                type="file"
                accept=".pdf,application/pdf"
                className="hidden"
                disabled={uploadingPdf}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) onReplacePdf(file);
                }}
              />
            </label>
          )}
        </div>
        {sourceFileKey ? (
          <iframe
            src={buildFileUrl(sourceFileKey)}
            title="Xem trước đề PDF"
            className="min-h-[60vh] w-full flex-1 rounded border"
          />
        ) : (
          <div className="flex flex-1 items-center justify-center rounded border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400">
            Chưa có tệp PDF. Vui lòng tải lên đề PDF nguyên bản để xem song song với phiếu trả lời.
          </div>
        )}
      </div>

      {/* Right pane: Bulk generator + Scoring config + Fast Answer Key Grid */}
      <div className="space-y-4">
        <BulkQuestionGenerator questions={questions} onChange={onQuestionsChange} />

        <ScoringConfigPanel
          questions={questions}
          config={scoringConfig}
          onConfigChange={onScoringConfigChange}
          onQuestionsChange={onQuestionsChange}
          tfSubItemCount={maxTfItems}
        />

        <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Bảng đáp án nhanh &amp; Điểm từng câu ({questions.length} câu)
            </h3>
          </div>

          {questions.length === 0 ? (
            <p className="rounded border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400">
              Thêm câu hỏi ở khung trên để nhập đáp án nhanh.
            </p>
          ) : (
            <div className="max-h-[65vh] divide-y divide-slate-200 overflow-auto rounded-lg border border-slate-200 dark:divide-slate-700 dark:border-slate-700">
              {questions.map((q, idx) => (
                <div
                  key={q.tempId}
                  className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm hover:bg-slate-50 dark:hover:bg-slate-800/60"
                >
                  <span className="w-16 font-semibold text-slate-800 dark:text-slate-100">Câu {idx + 1}</span>
                  <span className="w-10 rounded bg-slate-100 px-1.5 py-0.5 text-center text-xs font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    {TYPE_SHORT[q.type] ?? "TLN"}
                  </span>

                  {/* Fast answer key input */}
                  <div className="flex flex-1 flex-wrap items-center gap-1.5">
                    {q.type === "MCQ" &&
                      ((q.options as McqOptionItem[]) || [
                        { key: "A", html: "" },
                        { key: "B", html: "" },
                        { key: "C", html: "" },
                        { key: "D", html: "" },
                      ]).map((opt) => {
                        const active =
                          typeof q.correctAnswer === "string" &&
                          q.correctAnswer.toUpperCase() === opt.key.toUpperCase();
                        return (
                          <button
                            key={opt.key}
                            type="button"
                            onClick={() => updateQuestion(idx, { correctAnswer: opt.key })}
                            className={`h-7 min-w-7 rounded border px-2 text-xs font-semibold ${
                              active
                                ? "border-blue-600 bg-blue-600 text-white"
                                : "border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                            }`}
                          >
                            {opt.key}
                          </button>
                        );
                      })}

                    {q.type === "TRUE_FALSE" &&
                      ((q.options as TrueFalseSubItem[]) || []).map((item, sIdx) => {
                        const ansMap =
                          q.correctAnswer &&
                          typeof q.correctAnswer === "object" &&
                          !Array.isArray(q.correctAnswer)
                            ? (q.correctAnswer as Record<string, boolean>)
                            : {};
                        const isTrue = ansMap[item.key] ?? item.isTrue;
                        return (
                          <button
                            key={item.key}
                            type="button"
                            onClick={() => {
                              const nextVal = !isTrue;
                              const nextOpts = [...((q.options as TrueFalseSubItem[]) || [])];
                              nextOpts[sIdx] = { ...item, isTrue: nextVal };
                              updateQuestion(idx, {
                                options: nextOpts,
                                correctAnswer: { ...ansMap, [item.key]: nextVal },
                              });
                            }}
                            className={`rounded border px-2 py-1 text-xs font-semibold ${
                              isTrue
                                ? "border-emerald-600 bg-emerald-50 text-emerald-700 dark:border-emerald-500/60 dark:bg-emerald-950/50 dark:text-emerald-300"
                                : "border-rose-600 bg-rose-50 text-rose-700 dark:border-rose-500/60 dark:bg-rose-950/50 dark:text-rose-300"
                            }`}
                            title={`Bấm để đổi ${item.key} giữa Đúng / Sai`}
                          >
                            {item.key}:{isTrue ? "Đ" : "S"}
                          </button>
                        );
                      })}

                    {q.type === "SHORT_ANSWER" && (
                      <input
                        type="text"
                        placeholder="Đáp án (vd: -1.25 | -5/4)"
                        className="w-full min-w-[140px] max-w-xs rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                        value={
                          Array.isArray(q.correctAnswer)
                            ? q.correctAnswer.join(" | ")
                            : typeof q.correctAnswer === "string"
                              ? q.correctAnswer
                              : ""
                        }
                        onChange={(e) => {
                          const vals = e.target.value
                            .split("|")
                            .map((s) => s.trim())
                            .filter(Boolean);
                          updateQuestion(idx, { correctAnswer: vals.length ? vals : [""] });
                        }}
                      />
                    )}
                  </div>

                  {/* Per-question points */}
                  <label className="flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300">
                    Điểm
                    <input
                      type="number"
                      min={0}
                      step="0.05"
                      className="w-16 rounded border border-slate-300 bg-white px-1.5 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      value={q.points}
                      onChange={(e) =>
                        updateQuestion(idx, {
                          points: Math.max(0, Number(e.target.value) || 0),
                        })
                      }
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => removeQuestion(idx)}
                    className="text-xs text-red-600 hover:underline dark:text-red-400"
                  >
                    Xóa
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

export default PdfSheetEditor;
