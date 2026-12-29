"use client";

import { useState } from "react";
import { generateBulkQuestions } from "@/lib/grading";
import type { ParsedQuestion, QuestionType } from "@/lib/types/exam";

interface Props {
  questions: ParsedQuestion[];
  onChange: (q: ParsedQuestion[]) => void;
}

type SupportedExamType = "MCQ" | "TRUE_FALSE" | "SHORT_ANSWER";

const LABEL: Record<SupportedExamType, string> = {
  MCQ: "Trắc nghiệm",
  TRUE_FALSE: "Đúng/Sai",
  SHORT_ANSWER: "Trả lời ngắn",
};

const reindex = (qs: ParsedQuestion[]) => qs.map((q, i) => ({ ...q, orderIndex: i }));

export function BulkQuestionGenerator({ questions, onChange }: Props) {
  const [count, setCount] = useState(10);
  const [type, setType] = useState<SupportedExamType>("MCQ");
  const [optCount, setOptCount] = useState(4);
  const [subCount, setSubCount] = useState(4);

  const add = (n: number) => {
    const created = generateBulkQuestions({
      count: n,
      type,
      startOrderIndex: questions.length,
      mcqOptionCount: optCount,
      trueFalseSubItemCount: subCount,
    });
    onChange(reindex([...questions, ...created]));
  };

  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= questions.length) return;
    const next = [...questions];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(reindex(next));
  };

  return (
    <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
      <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">Thêm câu hỏi ({questions.length} câu)</h3>
      <div className="flex flex-wrap items-end gap-3 text-slate-800 dark:text-slate-200">
        <label className="text-sm">
          Số câu
          <input
            type="number"
            min={1}
            max={2000}
            className="mt-1 block w-24 rounded border border-slate-300 bg-white px-2 py-1 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            value={count}
            onChange={(e) => setCount(Math.max(1, Number(e.target.value) || 1))}
          />
        </label>
        <label className="text-sm">
          Dạng câu
          <select
            className="mt-1 block rounded border border-slate-300 bg-white px-2 py-1 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            value={type}
            onChange={(e) => setType(e.target.value as SupportedExamType)}
          >
            {(Object.keys(LABEL) as SupportedExamType[]).map((t) => (
              <option key={t} value={t}>{LABEL[t]}</option>
            ))}
          </select>
        </label>
        {type === "MCQ" && (
          <label className="text-sm">
            Số đáp án (A..{String.fromCharCode(64 + optCount)})
            <select className="mt-1 block rounded border border-slate-300 bg-white px-2 py-1 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100" value={optCount} onChange={(e) => setOptCount(Number(e.target.value))}>
              {[2, 3, 4, 5, 6, 7, 8].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
        )}
        {type === "TRUE_FALSE" && (
          <label className="text-sm">
            Số ý (a..{String.fromCharCode(96 + subCount)})
            <select className="mt-1 block rounded border border-slate-300 bg-white px-2 py-1 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100" value={subCount} onChange={(e) => setSubCount(Number(e.target.value))}>
              {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
        )}
        <button type="button" onClick={() => add(count)} className="min-h-[42px] rounded-xl bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700">
          Thêm {count} câu
        </button>
        <button type="button" onClick={() => add(1)} className="min-h-[42px] rounded-xl border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800">
          Thêm 1 câu
        </button>
      </div>

      {questions.length > 0 && (
        <ul className="max-h-64 divide-y divide-slate-200 overflow-auto rounded border border-slate-200 text-sm dark:divide-slate-700 dark:border-slate-700">
          {questions.map((q, i) => (
            <li key={q.tempId} className="flex items-center gap-2 px-2 py-1 text-slate-800 dark:text-slate-200">
              <span className="w-12 font-medium">Câu {i + 1}</span>
              <span className="flex-1 text-slate-600 dark:text-slate-400">
                {LABEL[q.type as SupportedExamType] ?? "Trả lời ngắn"}
              </span>
              <button type="button" onClick={() => move(i, -1)} disabled={i === 0} className="px-1 disabled:opacity-30">↑</button>
              <button type="button" onClick={() => move(i, 1)} disabled={i === questions.length - 1} className="px-1 disabled:opacity-30">↓</button>
              <button type="button" onClick={() => onChange(reindex(questions.filter((_, k) => k !== i)))} className="px-1 text-red-600 dark:text-red-400">Xóa</button>
            </li>
          ))}
        </ul>
      )}
      {questions.length > 0 && (
        <button type="button" onClick={() => onChange([])} className="text-sm text-red-600 dark:text-red-400">Xóa tất cả</button>
      )}
    </section>
  );
}

export default BulkQuestionGenerator;
