"use client";

import { useMemo } from "react";
import { applyTypeScoringConfig } from "@/lib/grading";
import type { ExamScoringConfig, QuestionType, TrueFalseScoringMode } from "@/lib/types/exam";

type Q = { type: QuestionType; points: number };

interface Props<T extends Q> {
  questions: T[];
  config: ExamScoringConfig;
  onConfigChange: (c: ExamScoringConfig) => void;
  onQuestionsChange: (q: T[]) => void;
  tfSubItemCount?: number;
}

const TYPES: { type: QuestionType; label: string }[] = [
  { type: "MCQ", label: "Trắc nghiệm" },
  { type: "TRUE_FALSE", label: "Đúng/Sai" },
  { type: "SHORT_ANSWER", label: "Trả lời ngắn" },
];

const TF_MODES: { value: TrueFalseScoringMode; label: string }[] = [
  { value: "GRADUATED", label: "Bậc thang Bộ GD&ĐT (10% / 25% / 50% / 100%)" },
  { value: "EQUAL", label: "Chia đều theo số ý đúng" },
  { value: "CUSTOM", label: "Tự nhập điểm từng mức đúng (1..N ý đúng)" },
];

export function ScoringConfigPanel<T extends Q>({
  questions,
  config,
  onConfigChange,
  onQuestionsChange,
  tfSubItemCount = 4,
}: Props<T>) {
  const total = useMemo(
    () => questions.reduce((s, q) => s + (Number(q.points) || 0), 0),
    [questions]
  );
  const scale = config.targetScale ?? null;
  const tfMode = config.trueFalseMode ?? "GRADUATED";
  const tfMaxPoints = useMemo(() => {
    const tfQs = questions.filter((q) => q.type === "TRUE_FALSE");
    if (tfQs.length === 0) return null;
    return Math.min(...tfQs.map((q) => Number(q.points) || 0));
  }, [questions]);

  const customStepWarning = useMemo(() => {
    if (tfMode !== "CUSTOM") return null;
    const steps = config.customTrueFalseSteps;
    let prev = -Infinity;
    for (let k = 1; k <= tfSubItemCount; k++) {
      const raw =
        steps?.[k] ??
        (steps as unknown as Record<string, unknown> | undefined)?.[String(k)];
      if (raw === undefined || raw === null || raw === "") {
        return `Chưa nhập điểm cho mức ${k} ý đúng.`;
      }
      const val = Number(raw);
      if (!Number.isFinite(val) || val < 0) {
        return `Mức ${k} ý đúng không được âm.`;
      }
      if (tfMaxPoints !== null && val > tfMaxPoints + 1e-6) {
        return `Mức ${k} ý đúng (${val}) vượt quá điểm câu Đúng/Sai (${tfMaxPoints}).`;
      }
      if (k > 1 && val < prev - 1e-6) {
        return `Điểm mức ${k} ý đúng (${val}) không được nhỏ hơn mức ${k - 1} ý đúng (${prev}).`;
      }
      prev = val;
    }
    return null;
  }, [tfMode, config.customTrueFalseSteps, tfSubItemCount, tfMaxPoints]);

  const setRule = (type: QuestionType, patch: Partial<{ mode: "POINTS_PER_QUESTION" | "TOTAL_FOR_TYPE"; value: number }>) => {
    const cur = config.byType?.[type] ?? { mode: "POINTS_PER_QUESTION" as const, value: 0 };
    onConfigChange({ ...config, byType: { ...config.byType, [type]: { ...cur, ...patch } } });
  };

  const apply = (type: QuestionType) => {
    const rule = config.byType?.[type];
    if (!rule) return;
    const only = applyTypeScoringConfig(questions, { byType: { [type]: rule } });
    onQuestionsChange(only);
  };

  return (
    <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
      <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">Cấu hình điểm</h3>

      {TYPES.map(({ type, label }) => {
        const count = questions.filter((q) => q.type === type).length;
        const rule = config.byType?.[type] ?? { mode: "POINTS_PER_QUESTION" as const, value: 0 };
        return (
          <div key={type} className="grid grid-cols-1 items-center gap-2 border-b border-slate-200 pb-3 dark:border-slate-700 md:grid-cols-[130px_1fr_110px_auto]">
            <div className="font-medium text-slate-900 dark:text-slate-100">
              {label} <span className="text-xs text-slate-500 dark:text-slate-400">({count} câu)</span>
            </div>
            <select
              className="rounded border border-slate-300 bg-white px-2 py-1 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              value={rule.mode}
              onChange={(e) => setRule(type, { mode: e.target.value as "POINTS_PER_QUESTION" | "TOTAL_FOR_TYPE" })}
            >
              <option value="POINTS_PER_QUESTION">Điểm mỗi câu</option>
              <option value="TOTAL_FOR_TYPE">Tổng điểm cả dạng (tự chia đều)</option>
            </select>
            <input
              type="number"
              min={0}
              step="0.05"
              className="rounded border border-slate-300 bg-white px-2 py-1 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              value={rule.value}
              onChange={(e) => setRule(type, { value: Number(e.target.value) })}
            />
            <button
              type="button"
              disabled={count === 0}
              onClick={() => apply(type)}
              className="min-h-[42px] rounded-xl bg-blue-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-40"
            >
              Áp dụng điểm
            </button>
          </div>
        );
      })}

      <div className="space-y-2">
        <label className="block text-sm font-medium text-slate-800 dark:text-slate-200">Cách tính điểm câu Đúng/Sai</label>
        <select
          className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          value={tfMode}
          onChange={(e) => onConfigChange({ ...config, trueFalseMode: e.target.value as TrueFalseScoringMode })}
        >
          {TF_MODES.map((m) => (
            <option key={m.value} value={m.value}>{m.label}</option>
          ))}
        </select>
        {tfMode === "CUSTOM" && (
          <div className="space-y-2">
            <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
              {Array.from({ length: tfSubItemCount }, (_, i) => i + 1).map((k) => (
                <label key={k} className="text-sm text-slate-700 dark:text-slate-300">
                  {k} ý đúng
                  <input
                    type="number"
                    min={0}
                    step="0.05"
                    className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    value={config.customTrueFalseSteps?.[k] ?? ""}
                    onChange={(e) => {
                      const nextSteps: Record<number, number> = {
                        ...config.customTrueFalseSteps,
                      };
                      if (e.target.value === "") {
                        delete nextSteps[k];
                      } else {
                        nextSteps[k] = Number(e.target.value);
                      }
                      onConfigChange({
                        ...config,
                        customTrueFalseSteps: nextSteps,
                      });
                    }}
                  />
                </label>
              ))}
            </div>
            {customStepWarning && (
              <p className="rounded border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs text-amber-800 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200">
                {customStepWarning}
              </p>
            )}
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3 text-sm text-slate-800 dark:text-slate-200">
        <label className="flex items-center gap-2">
          Quy đổi thang điểm
          <select
            className="rounded border border-slate-300 bg-white px-2 py-1 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            value={scale === null ? "raw" : String(scale)}
            onChange={(e) =>
              onConfigChange({ ...config, targetScale: e.target.value === "raw" ? null : Number(e.target.value) })
            }
          >
            <option value="raw">Tổng điểm thô</option>
            <option value="10">Quy đổi thang 10</option>
            <option value="100">Quy đổi thang 100</option>
          </select>
        </label>
        <div className="ml-auto text-base font-semibold">
          Tổng điểm toàn đề: {Math.round(total * 10000) / 10000}
          {scale ? ` → ${scale}` : ""}
        </div>
      </div>
    </section>
  );
}

export default ScoringConfigPanel;
