"use client";

import "katex/dist/katex.min.css";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { renderLatexHtml } from "@/lib/latex";
import type {
  CorrectAnswerData,
  ParsedQuestion,
  ParsedSection,
  QuestionOptions,
} from "@/lib/types/exam";

export type BankQuestionType = "MCQ" | "TRUE_FALSE" | "SHORT_ANSWER";

export interface QuestionBankExamSummary {
  id: string;
  title: string;
  createdAt: string;
  counts: {
    MCQ: number;
    TRUE_FALSE: number;
    SHORT_ANSWER: number;
    total: number;
  };
}

export interface QuestionBankItem {
  id: string;
  sourceExamId: string;
  sourceExamTitle: string;
  orderIndex: number;
  type: BankQuestionType;
  promptHtml: string;
  points: number;
  options: QuestionOptions | null;
  correctAnswer: CorrectAnswerData | null;
  explanationHtml: string | null;
}

export type ComposeFromBankOptions =
  | {
      mode: "RANDOM";
      counts: Partial<Record<BankQuestionType, number>>;
    }
  | {
      mode: "MANUAL";
      selectedIds: string[];
    };

export interface ComposedBankExam {
  sections: ParsedSection[];
  questions: ParsedQuestion[];
  selectedCountByType: Record<BankQuestionType, number>;
}

const BANK_TYPE_ORDER: BankQuestionType[] = ["MCQ", "TRUE_FALSE", "SHORT_ANSWER"];

const BANK_SECTION_TITLES: Record<BankQuestionType, string> = {
  MCQ: "Phần I. Trắc nghiệm nhiều phương án lựa chọn",
  TRUE_FALSE: "Phần II. Trắc nghiệm Đúng/Sai",
  SHORT_ANSWER: "Phần III. Trả lời ngắn",
};

const BANK_TYPE_LABELS: Record<BankQuestionType, string> = {
  MCQ: "Trắc nghiệm",
  TRUE_FALSE: "Đúng/Sai",
  SHORT_ANSWER: "Trả lời ngắn",
};

function cloneBankValue<T>(value: T): T {
  if (value === null || value === undefined || typeof value !== "object") {
    return value;
  }
  if (typeof structuredClone === "function") {
    return structuredClone(value);
  }
  return JSON.parse(JSON.stringify(value)) as T;
}

/**
 * Pure helper that builds independent ParsedSection[] and ParsedQuestion[]
 * from a question bank pool using either randomized per-type counts or manual IDs.
 */
export function composeFromQuestionBank(
  pool: QuestionBankItem[],
  opts: ComposeFromBankOptions,
  rng: () => number = Math.random
): ComposedBankExam {
  const dedupedPool: QuestionBankItem[] = [];
  const seenIds = new Set<string>();
  for (const item of pool) {
    if (!item?.id || seenIds.has(item.id)) continue;
    seenIds.add(item.id);
    dedupedPool.push(item);
  }

  const pickedByType: Record<BankQuestionType, QuestionBankItem[]> = {
    MCQ: [],
    TRUE_FALSE: [],
    SHORT_ANSWER: [],
  };

  if (opts.mode === "RANDOM") {
    for (const type of BANK_TYPE_ORDER) {
      const requested = Math.max(0, Math.floor(Number(opts.counts[type]) || 0));
      if (requested === 0) continue;
      const candidates = dedupedPool.filter((q) => q.type === type);
      if (candidates.length === 0) continue;

      const shuffled = [...candidates];
      for (let i = shuffled.length - 1; i > 0; i -= 1) {
        const raw = rng();
        const safeRng = Number.isFinite(raw)
          ? Math.min(0.999999999999, Math.max(0, raw))
          : 0;
        const j = Math.floor(safeRng * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
      }
      pickedByType[type] = shuffled.slice(0, Math.min(requested, shuffled.length));
    }
  } else {
    const selectedSet = new Set(opts.selectedIds);
    for (const item of dedupedPool) {
      if (selectedSet.has(item.id) && pickedByType[item.type]) {
        pickedByType[item.type].push(item);
      }
    }
  }

  const runSalt = Math.random().toString(36).slice(2, 7);
  const sections: ParsedSection[] = [];
  const questions: ParsedQuestion[] = [];
  const selectedCountByType: Record<BankQuestionType, number> = {
    MCQ: 0,
    TRUE_FALSE: 0,
    SHORT_ANSWER: 0,
  };

  for (const type of BANK_TYPE_ORDER) {
    const items = pickedByType[type];
    if (items.length === 0) continue;

    selectedCountByType[type] = items.length;
    const sectionTempId = `bank_sec_${type.toLowerCase()}_${sections.length}_${runSalt}`;
    sections.push({
      tempId: sectionTempId,
      title: BANK_SECTION_TITLES[type],
      passageHtml: null,
      keepTogether: false,
      orderIndex: sections.length,
    });

    for (const item of items) {
      const idx = questions.length;
      questions.push({
        tempId: `bank_q_${idx}_${runSalt}`,
        sectionTempId,
        orderIndex: idx,
        type: item.type,
        promptHtml: item.promptHtml,
        points: Number(item.points) > 0 ? Number(item.points) : 1,
        options: cloneBankValue(item.options),
        correctAnswer: cloneBankValue(item.correctAnswer),
        explanationHtml: item.explanationHtml ?? null,
      });
    }
  }

  return { sections, questions, selectedCountByType };
}

export interface QuestionBankPickerProps {
  onApply: (composed: {
    sections: ParsedSection[];
    questions: ParsedQuestion[];
  }) => void;
  currentQuestionCount?: number;
}

export function QuestionBankPicker({
  onApply,
  currentQuestionCount = 0,
}: QuestionBankPickerProps) {
  const [exams, setExams] = useState<QuestionBankExamSummary[]>([]);
  const [loadingExams, setLoadingExams] = useState(true);
  const [examsError, setExamsError] = useState("");
  const [examSearch, setExamSearch] = useState("");
  const [selectedExamIds, setSelectedExamIds] = useState<string[]>([]);

  const [poolQuestions, setPoolQuestions] = useState<QuestionBankItem[]>([]);
  const [loadingQuestions, setLoadingQuestions] = useState(false);
  const [questionsError, setQuestionsError] = useState("");

  const [composeMode, setComposeMode] = useState<"RANDOM" | "MANUAL">("RANDOM");
  const [randomCounts, setRandomCounts] = useState<Record<BankQuestionType, string>>({
    MCQ: "5",
    TRUE_FALSE: "0",
    SHORT_ANSWER: "0",
  });

  const [typeFilter, setTypeFilter] = useState<"ALL" | BankQuestionType>("ALL");
  const [questionSearch, setQuestionSearch] = useState("");
  const [manualSelectedIds, setManualSelectedIds] = useState<string[]>([]);
  const [notice, setNotice] = useState("");

  const questionReqSeqRef = useRef(0);

  const loadExams = useCallback(async () => {
    setLoadingExams(true);
    setExamsError("");
    try {
      const res = await fetch("/api/exams/question-bank", { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setExamsError(data.error ?? "Không tải được danh sách đề nguồn.");
        setExams([]);
        return;
      }
      setExams(Array.isArray(data.exams) ? data.exams : []);
    } catch {
      setExamsError("Lỗi kết nối khi tải ngân hàng đề cũ.");
    } finally {
      setLoadingExams(false);
    }
  }, []);

  useEffect(() => {
    void loadExams();
  }, [loadExams]);

  useEffect(() => {
    const seq = ++questionReqSeqRef.current;
    if (selectedExamIds.length === 0) {
      setPoolQuestions([]);
      setLoadingQuestions(false);
      setQuestionsError("");
      setManualSelectedIds([]);
      return;
    }

    setLoadingQuestions(true);
    setQuestionsError("");

    const qs = encodeURIComponent(selectedExamIds.slice(0, 30).join(","));
    fetch(`/api/exams/question-bank?examIds=${qs}`, { cache: "no-store" })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (seq !== questionReqSeqRef.current) return;
        if (!res.ok) {
          setQuestionsError(data.error ?? "Không tải được câu hỏi từ đề đã chọn.");
          setPoolQuestions([]);
          return;
        }
        const rows: QuestionBankItem[] = Array.isArray(data.questions) ? data.questions : [];
        setPoolQuestions(rows);
        const validSet = new Set(rows.map((r) => r.id));
        setManualSelectedIds((prev) => prev.filter((id) => validSet.has(id)));
      })
      .catch(() => {
        if (seq === questionReqSeqRef.current) {
          setQuestionsError("Lỗi kết nối khi tải câu hỏi từ đề đã chọn.");
        }
      })
      .finally(() => {
        if (seq === questionReqSeqRef.current) {
          setLoadingQuestions(false);
        }
      });
  }, [selectedExamIds]);

  const filteredExams = useMemo(() => {
    const q = examSearch.trim().toLowerCase();
    return exams.filter((ex) => !q || ex.title.toLowerCase().includes(q));
  }, [exams, examSearch]);

  const poolCounts = useMemo(() => {
    const counts: Record<BankQuestionType, number> = {
      MCQ: 0,
      TRUE_FALSE: 0,
      SHORT_ANSWER: 0,
    };
    for (const q of poolQuestions) {
      if (counts[q.type] !== undefined) counts[q.type] += 1;
    }
    return counts;
  }, [poolQuestions]);

  const filteredPoolQuestions = useMemo(() => {
    const kw = questionSearch.trim().toLowerCase();
    return poolQuestions.filter((q) => {
      if (typeFilter !== "ALL" && q.type !== typeFilter) return false;
      if (kw) {
        const hay = `${q.promptHtml} ${q.sourceExamTitle}`.toLowerCase();
        if (!hay.includes(kw)) return false;
      }
      return true;
    });
  }, [poolQuestions, typeFilter, questionSearch]);

  const manualSelectedSet = useMemo(() => new Set(manualSelectedIds), [manualSelectedIds]);

  function toggleExam(id: string) {
    setNotice("");
    setSelectedExamIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  function selectAllFilteredExams() {
    setNotice("");
    const cappedIds = filteredExams.slice(0, 30).map((e) => e.id);
    setSelectedExamIds((prev) => {
      const merged = new Set([...prev, ...cappedIds]);
      return Array.from(merged).slice(0, 30);
    });
  }

  function applyComposed(composed: ComposedBankExam) {
    if (composed.questions.length === 0) {
      setNotice("Không có câu hỏi nào khớp với cấu hình đã chọn.");
      return;
    }
    if (
      currentQuestionCount > 0 &&
      !window.confirm(
        `Thay thế ${currentQuestionCount} câu hỏi hiện có bằng ${composed.questions.length} câu hỏi vừa chọn?`
      )
    ) {
      return;
    }
    onApply({ sections: composed.sections, questions: composed.questions });
    setNotice(
      `Đã đưa ${composed.questions.length} câu hỏi vào đề bên dưới (Trắc nghiệm: ${composed.selectedCountByType.MCQ}, Đúng/Sai: ${composed.selectedCountByType.TRUE_FALSE}, Trả lời ngắn: ${composed.selectedCountByType.SHORT_ANSWER}).`
    );
  }

  function handleRandomCompose() {
    const composed = composeFromQuestionBank(poolQuestions, {
      mode: "RANDOM",
      counts: {
        MCQ: Math.max(0, Math.floor(Number(randomCounts.MCQ) || 0)),
        TRUE_FALSE: Math.max(0, Math.floor(Number(randomCounts.TRUE_FALSE) || 0)),
        SHORT_ANSWER: Math.max(0, Math.floor(Number(randomCounts.SHORT_ANSWER) || 0)),
      },
    });
    applyComposed(composed);
  }

  function handleManualCompose() {
    const composed = composeFromQuestionBank(poolQuestions, {
      mode: "MANUAL",
      selectedIds: manualSelectedIds,
    });
    applyComposed(composed);
  }

  const totalRandomRequested =
    Math.max(0, Math.floor(Number(randomCounts.MCQ) || 0)) +
    Math.max(0, Math.floor(Number(randomCounts.TRUE_FALSE) || 0)) +
    Math.max(0, Math.floor(Number(randomCounts.SHORT_ANSWER) || 0));

  return (
    <section className="space-y-4 rounded-xl border border-slate-200 bg-white/95 p-4 shadow-xs dark:border-white/15 dark:bg-slate-900/70 dark:backdrop-blur-md">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Ngân hàng câu hỏi từ các đề đã tạo
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Chọn một hoặc nhiều đề tách câu đã lưu, sau đó bốc ngẫu nhiên theo dạng hoặc tích chọn từng câu.
          </p>
        </div>
        <span className="rounded-lg bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700 dark:bg-sky-500/15 dark:text-sky-300">
          Đã chọn {selectedExamIds.length} đề · {poolQuestions.length} câu trong nguồn
        </span>
      </div>

      {/* Step 1: Select source exams */}
      <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-white/10 dark:bg-slate-950/50">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <input
            type="search"
            value={examSearch}
            onChange={(e) => setExamSearch(e.target.value)}
            placeholder="Tìm đề thi nguồn..."
            aria-label="Tìm đề thi nguồn"
            className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 sm:w-72 dark:border-white/15 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500"
          />
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={filteredExams.length === 0}
              onClick={selectAllFilteredExams}
              className="inline-flex min-h-11 items-center rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-white/15 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              Chọn tất cả ({Math.min(30, filteredExams.length)})
            </button>
            {selectedExamIds.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setSelectedExamIds([]);
                  setNotice("");
                }}
                className="inline-flex min-h-11 items-center rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                Bỏ chọn đề
              </button>
            )}
          </div>
        </div>

        {loadingExams ? (
          <p className="py-3 text-xs text-slate-500 dark:text-slate-400">
            Đang tải danh sách đề thi của bạn...
          </p>
        ) : examsError ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-950/45 dark:text-red-300">
            <span>{examsError}</span>
            <button
              type="button"
              onClick={() => void loadExams()}
              className="inline-flex min-h-11 items-center font-semibold underline"
            >
              Thử lại
            </button>
          </div>
        ) : filteredExams.length === 0 ? (
          <p className="py-3 text-xs text-slate-500 dark:text-slate-400">
            Chưa có đề thi tách câu (PARSED) nào phù hợp. Hãy tạo đề thi tách câu trước để dùng làm ngân hàng đề.
          </p>
        ) : (
          <div className="grid max-h-56 gap-2 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-3">
            {filteredExams.map((ex) => {
              const checked = selectedExamIds.includes(ex.id);
              return (
                <label
                  key={ex.id}
                  className={`flex min-h-11 cursor-pointer items-start gap-2.5 rounded-lg border p-2.5 text-xs transition ${
                    checked
                      ? "border-blue-600 bg-blue-50/80 dark:border-sky-400 dark:bg-sky-950/40"
                      : "border-slate-200 bg-white hover:bg-slate-50 dark:border-white/10 dark:bg-slate-900/70 dark:hover:bg-slate-800/70"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleExam(ex.id)}
                    className="mt-0.5"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold text-slate-900 dark:text-slate-100">
                      {ex.title}
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      {ex.counts.total} câu (TN: {ex.counts.MCQ} · Đ/S: {ex.counts.TRUE_FALSE} · TLN: {ex.counts.SHORT_ANSWER})
                    </div>
                  </div>
                </label>
              );
            })}
          </div>
        )}
      </div>

      {/* Step 2: Compose controls */}
      {selectedExamIds.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-300 px-4 py-5 text-center text-xs text-slate-500 dark:border-white/15 dark:text-slate-400">
          Hãy chọn ít nhất 1 đề thi nguồn ở trên để bắt đầu bốc ngẫu nhiên hoặc tích chọn câu hỏi.
        </div>
      ) : loadingQuestions ? (
        <div className="rounded-lg border border-slate-200 px-4 py-5 text-center text-xs text-slate-500 dark:border-white/10 dark:text-slate-400">
          Đang tải {selectedExamIds.length} đề thi nguồn...
        </div>
      ) : questionsError ? (
        <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-950/45 dark:text-red-300">
          {questionsError}
        </div>
      ) : (
        <div className="space-y-4">
          {/* Sub-mode switcher */}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setComposeMode("RANDOM")}
              className={`inline-flex min-h-11 items-center rounded-xl border px-4 py-2 text-sm font-semibold transition ${
                composeMode === "RANDOM"
                  ? "border-blue-600 bg-blue-600 text-white dark:border-sky-500 dark:bg-sky-600"
                  : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              }`}
            >
              Bốc ngẫu nhiên theo dạng
            </button>
            <button
              type="button"
              onClick={() => setComposeMode("MANUAL")}
              className={`inline-flex min-h-11 items-center rounded-xl border px-4 py-2 text-sm font-semibold transition ${
                composeMode === "MANUAL"
                  ? "border-blue-600 bg-blue-600 text-white dark:border-sky-500 dark:bg-sky-600"
                  : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              }`}
            >
              Tích chọn từng câu ({manualSelectedIds.length} đã chọn)
            </button>
          </div>

          {composeMode === "RANDOM" ? (
            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-white/10 dark:bg-slate-950/50">
              <div className="grid gap-3 sm:grid-cols-3">
                {BANK_TYPE_ORDER.map((type) => {
                  const maxAvail = poolCounts[type];
                  return (
                    <label key={type} className="block text-sm">
                      <span className="font-medium text-slate-700 dark:text-slate-200">
                        {BANK_TYPE_LABELS[type]}{" "}
                        <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
                          (có sẵn {maxAvail})
                        </span>
                      </span>
                      <input
                        type="number"
                        min={0}
                        max={maxAvail}
                        value={randomCounts[type]}
                        onChange={(e) => {
                          setNotice("");
                          setRandomCounts((prev) => ({ ...prev, [type]: e.target.value }));
                        }}
                        className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 dark:border-white/15 dark:bg-slate-900 dark:text-slate-100"
                      />
                    </label>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Mỗi câu chỉ được chọn tối đa 1 lần; nếu số yêu cầu vượt quá nguồn có sẵn sẽ lấy toàn bộ câu thuộc dạng đó.
                </p>
                <button
                  type="button"
                  disabled={poolQuestions.length === 0 || totalRandomRequested === 0}
                  onClick={handleRandomCompose}
                  className="inline-flex min-h-11 items-center rounded-xl bg-blue-600 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50 dark:bg-sky-600 dark:hover:bg-sky-500"
                >
                  Bốc ngẫu nhiên vào đề
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-white/10 dark:bg-slate-950/50">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={typeFilter}
                    onChange={(e) => setTypeFilter(e.target.value as "ALL" | BankQuestionType)}
                    aria-label="Lọc theo dạng câu hỏi"
                    className="min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 dark:border-white/15 dark:bg-slate-900 dark:text-slate-100"
                  >
                    <option value="ALL">Tất cả dạng ({poolQuestions.length})</option>
                    <option value="MCQ">Trắc nghiệm ({poolCounts.MCQ})</option>
                    <option value="TRUE_FALSE">Đúng/Sai ({poolCounts.TRUE_FALSE})</option>
                    <option value="SHORT_ANSWER">Trả lời ngắn ({poolCounts.SHORT_ANSWER})</option>
                  </select>
                  <input
                    type="search"
                    value={questionSearch}
                    onChange={(e) => setQuestionSearch(e.target.value)}
                    placeholder="Tìm nội dung câu hỏi..."
                    aria-label="Tìm nội dung câu hỏi"
                    className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 sm:w-64 dark:border-white/15 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={filteredPoolQuestions.length === 0}
                    onClick={() => {
                      setNotice("");
                      const filteredIds = filteredPoolQuestions.map((q) => q.id);
                      setManualSelectedIds((prev) =>
                        Array.from(new Set([...prev, ...filteredIds]))
                      );
                    }}
                    className="inline-flex min-h-11 items-center rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-white/15 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    Chọn tất cả đang lọc ({filteredPoolQuestions.length})
                  </button>
                  {manualSelectedIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setNotice("");
                        setManualSelectedIds([]);
                      }}
                      className="inline-flex min-h-11 items-center rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                    >
                      Bỏ chọn hết
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={manualSelectedIds.length === 0}
                    onClick={handleManualCompose}
                    className="inline-flex min-h-11 items-center rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50 dark:bg-sky-600 dark:hover:bg-sky-500"
                  >
                    Đưa {manualSelectedIds.length} câu đã chọn vào đề
                  </button>
                </div>
              </div>

              {filteredPoolQuestions.length === 0 ? (
                <p className="py-4 text-center text-xs text-slate-500 dark:text-slate-400">
                  Không có câu hỏi nào phù hợp bộ lọc hiện tại.
                </p>
              ) : (
                <div className="max-h-[420px] space-y-2 overflow-y-auto pr-1">
                  {filteredPoolQuestions.map((q) => {
                    const checked = manualSelectedSet.has(q.id);
                    return (
                      <label
                        key={q.id}
                        className={`flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border p-3 transition ${
                          checked
                            ? "border-blue-600 bg-blue-50/75 dark:border-sky-400 dark:bg-sky-950/35"
                            : "border-slate-200 bg-white hover:bg-slate-50 dark:border-white/10 dark:bg-slate-900/75 dark:hover:bg-slate-800/70"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => {
                            setNotice("");
                            setManualSelectedIds((prev) =>
                              prev.includes(q.id)
                                ? prev.filter((id) => id !== q.id)
                                : [...prev, q.id]
                            );
                          }}
                          className="mt-1"
                        />
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                            <span className="rounded bg-blue-100 px-2 py-0.5 font-semibold text-blue-800 dark:bg-sky-950/70 dark:text-sky-300">
                              {BANK_TYPE_LABELS[q.type]}
                            </span>
                            <span className="rounded bg-slate-100 px-2 py-0.5 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                              {q.sourceExamTitle}
                            </span>
                            <span className="text-slate-500 dark:text-slate-400">
                              {q.points} đ
                            </span>
                          </div>
                          <div
                            className="text-sm leading-relaxed text-slate-800 dark:text-slate-100 [&_img]:my-1 [&_img]:max-h-32 [&_img]:rounded"
                            dangerouslySetInnerHTML={{
                              __html: renderLatexHtml(q.promptHtml),
                            }}
                          />
                        </div>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800 dark:border-emerald-500/35 dark:bg-emerald-950/45 dark:text-emerald-200"
        >
          {notice}
        </div>
      )}
    </section>
  );
}

export default QuestionBankPicker;
