"use client";

import { useMemo, useState } from "react";
import "katex/dist/katex.min.css";
import { CheckCircle2, RotateCcw } from "lucide-react";
import {
  AnswerResultDisplay,
  buildMcqDisplayLabelMap,
} from "@/components/exam/AnswerResultDisplay";
import { ExamLeaderboard } from "@/components/exam/ExamLeaderboard";
import {
  hasInvalidDecimalComma,
  normalizeShortAnswer,
  parseShortAnswerVariants,
} from "@/lib/grading";
import type {
  VisibleAttemptResult,
  VisibleQuestionResult,
} from "@/lib/exam-visibility";
import { renderLatexHtml } from "@/lib/latex";

export type AttemptResultFilter = "all" | "wrong" | "correct";

export interface IndexedResultQuestion {
  question: VisibleQuestionResult;
  index: number;
}

export interface PartitionedResultQuestions {
  all: IndexedResultQuestion[];
  wrong: IndexedResultQuestion[];
  correct: IndexedResultQuestion[];
}

export function partitionResultQuestions(
  questions: VisibleQuestionResult[],
  canViewScore: boolean
): PartitionedResultQuestions {
  const all: IndexedResultQuestion[] = [];
  const wrong: IndexedResultQuestion[] = [];
  const correct: IndexedResultQuestion[] = [];

  for (let index = 0; index < questions.length; index++) {
    const question = questions[index];
    const item = { question, index };
    all.push(item);

    if (question.isCorrect === true) {
      correct.push(item);
    } else if (
      question.isCorrect === false ||
      (canViewScore &&
        question.isCorrect === null &&
        !(question.type === "ESSAY" && question.pointsEarned === null))
    ) {
      wrong.push(item);
    }
  }

  return { all, wrong, correct };
}

export interface PracticeCheckResult {
  isCorrect: boolean;
  hint?: string;
}

export function resolvePracticeExpectedTrueFalse(
  question: { type?: string; options?: unknown; correctAnswer?: unknown }
): { keys: string[]; expected: Record<string, boolean> } {
  const expected: Record<string, boolean> = {};
  if (
    question.correctAnswer &&
    typeof question.correctAnswer === "object" &&
    !Array.isArray(question.correctAnswer)
  ) {
    for (const [k, v] of Object.entries(
      question.correctAnswer as Record<string, unknown>
    )) {
      if (typeof v === "boolean") expected[k.trim().toLowerCase()] = v;
    }
  }

  const optionKeys: string[] = [];
  if (Array.isArray(question.options)) {
    for (const item of question.options) {
      if (!item || typeof item !== "object") continue;
      const rec = item as { key?: unknown; isTrue?: unknown };
      if (typeof rec.key !== "string") continue;
      const k = rec.key.trim().toLowerCase();
      if (!k) continue;
      optionKeys.push(k);
      if (typeof expected[k] !== "boolean" && typeof rec.isTrue === "boolean") {
        expected[k] = rec.isTrue;
      }
    }
  }

  const keys = optionKeys.length > 0 ? optionKeys : Object.keys(expected);
  return { keys, expected };
}

export function checkPracticeAnswer(
  question: { type: string; options?: unknown; correctAnswer?: unknown },
  draftAnswer: unknown
): PracticeCheckResult {
  if (question.type === "MCQ") {
    const expected =
      typeof question.correctAnswer === "string"
        ? question.correctAnswer.trim().toUpperCase()
        : "";
    const chosen =
      typeof draftAnswer === "string" ? draftAnswer.trim().toUpperCase() : "";
    return { isCorrect: Boolean(expected && chosen && chosen === expected) };
  }

  if (question.type === "TRUE_FALSE") {
    const { keys, expected } = resolvePracticeExpectedTrueFalse(question);
    if (keys.length === 0) return { isCorrect: false };

    const draftObj =
      draftAnswer && typeof draftAnswer === "object" && !Array.isArray(draftAnswer)
        ? (draftAnswer as Record<string, unknown>)
        : {};
    const draftMap: Record<string, boolean> = {};
    for (const [k, v] of Object.entries(draftObj)) {
      if (typeof v === "boolean") draftMap[k.trim().toLowerCase()] = v;
    }

    let matched = 0;
    for (const k of keys) {
      if (typeof draftMap[k] === "boolean" && draftMap[k] === expected[k]) {
        matched++;
      }
    }
    const allMatched = matched === keys.length;
    return {
      isCorrect: allMatched,
      hint: allMatched
        ? undefined
        : `Đúng ${matched}/${keys.length} ý — kiểm tra lại các mệnh đề.`,
    };
  }

  if (question.type === "SHORT_ANSWER") {
    const rawInput =
      typeof draftAnswer === "string" || typeof draftAnswer === "number"
        ? String(draftAnswer)
        : "";
    let rawCorrect = question.correctAnswer;
    if (typeof rawCorrect === "string" && rawCorrect.trim().startsWith("[")) {
      try {
        rawCorrect = JSON.parse(rawCorrect);
      } catch {
        // treat as pipe-delimited / single string
      }
    }
    const accepted = parseShortAnswerVariants(rawCorrect);
    const normalizedStudent = normalizeShortAnswer(rawInput);
    const isMatch =
      normalizedStudent.length > 0 &&
      accepted.some((v) => normalizeShortAnswer(v) === normalizedStudent);
    return {
      isCorrect: isMatch,
      hint:
        !isMatch && hasInvalidDecimalComma(rawInput)
          ? "Hệ thống chỉ chấp nhận dấu chấm (.) cho số thập phân."
          : undefined,
    };
  }

  return { isCorrect: false };
}

export interface AttemptResultViewProps {
  result: VisibleAttemptResult;
  examTitle?: string;
  examSlug?: string;
  currentAttemptId?: string;
  onRetry?: () => void;
  retryLabel?: string;
}

const QUESTION_TYPE_LABEL: Record<string, string> = {
  MCQ: "Trắc nghiệm",
  TRUE_FALSE: "Đúng/Sai",
  SHORT_ANSWER: "Trả lời ngắn",
  ESSAY: "Tự luận",
};

function formatSubmittedAt(submittedAt: string | null): string | null {
  if (!submittedAt) return null;
  const parsed = Date.parse(submittedAt);
  if (Number.isNaN(parsed)) return null;
  return new Date(parsed).toLocaleString("vi-VN");
}

export function AttemptResultView({
  result,
  examTitle,
  examSlug,
  currentAttemptId,
  onRetry,
  retryLabel,
}: AttemptResultViewProps) {
  const submittedLabel = formatSubmittedAt(result.submittedAt);
  const [filter, setFilter] = useState<AttemptResultFilter>("all");
  const [practiceActive, setPracticeActive] = useState(false);
  const [practiceAnswers, setPracticeAnswers] = useState<Record<string, unknown>>({});
  const [practiceChecked, setPracticeChecked] = useState<
    Record<string, PracticeCheckResult>
  >({});
  const [practiceRevealed, setPracticeRevealed] = useState<Record<string, boolean>>({});

  const partitioned = useMemo(
    () => partitionResultQuestions(result.questions, result.canViewScore),
    [result.questions, result.canViewScore]
  );
  const practiceQuestions = useMemo(() => {
    if (!result.canViewAnswers) return [];
    return partitioned.wrong.filter(
      ({ question }) =>
        question.type !== "ESSAY" &&
        question.correctAnswer !== undefined &&
        question.correctAnswer !== null
    );
  }, [result.canViewAnswers, partitioned.wrong]);
  const practiceCorrectCount = useMemo(
    () =>
      practiceQuestions.filter(
        ({ question }) => practiceChecked[question.id]?.isCorrect === true
      ).length,
    [practiceQuestions, practiceChecked]
  );
  const filteredQuestions = partitioned[filter];

  const resetPracticeRound = () => {
    setPracticeAnswers({});
    setPracticeChecked({});
    setPracticeRevealed({});
  };

  return (
    <div className="space-y-6">
      {/* Summary Card */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6 dark:border-slate-700 dark:bg-slate-900">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
              <CheckCircle2 className="h-4 w-4" />
              {result.status === "GRADED"
                ? "Đã chấm điểm"
                : "Đã nộp bài thành công"}
            </div>
            {examTitle && (
              <h1 className="mt-2 text-xl font-bold text-slate-900 dark:text-slate-100">
                {examTitle}
              </h1>
            )}
            <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-600 dark:text-slate-300">
              <span>
                Mã đề: <span className="font-semibold">{result.examCode}</span>
              </span>
              <span>·</span>
              <span>Lần thi #{result.attemptNumber}</span>
              <span>·</span>
              <span>Vi phạm giám sát: {result.violationCount}</span>
              {submittedLabel && (
                <>
                  <span>·</span>
                  <span>Nộp lúc: {submittedLabel}</span>
                </>
              )}
            </p>
          </div>

          {result.canViewScore ? (
            <div className="shrink-0 rounded-xl border border-blue-200 bg-blue-50 px-5 py-3 text-center dark:border-blue-800 dark:bg-blue-950/40">
              <div className="text-xs font-medium text-blue-700 dark:text-blue-300">Điểm số</div>
              <div className="text-2xl font-bold text-blue-700 sm:text-3xl dark:text-blue-300">
                {result.totalScore !== null
                  ? `${result.totalScore} / ${result.maxPoints}`
                  : result.autoScore !== null
                    ? `${result.autoScore} / ${result.maxPoints}`
                    : "Đã nộp"}
              </div>
              {result.totalScore === null && result.autoScore !== null && (
                <div className="mt-0.5 text-[11px] font-medium text-blue-600 dark:text-blue-400">
                  (Điểm tự động · chờ chấm tự luận)
                </div>
              )}
            </div>
          ) : (
            <div className="max-w-xs rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
              {result.scoreHiddenReason ||
                "Điểm đang được ẩn theo cài đặt của giáo viên."}
            </div>
          )}
        </div>

        {onRetry && (
          <div className="mt-4 flex justify-end">
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <RotateCcw className="h-4 w-4" />
              {retryLabel || "Làm lại"}
            </button>
          </div>
        )}
      </div>

      {/* Question Breakdown */}
      {!result.canViewAnswers ? (
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-600 shadow-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
          {result.answerHiddenReason || "Đáp án chi tiết hiện chưa được mở."}
        </div>
      ) : (
        <div className="space-y-4">
          {result.hiddenWrongCount > 0 && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
              Đã ẩn {result.hiddenWrongCount} câu trả lời sai theo cấu hình bài
              thi.
            </div>
          )}

          {result.canViewAnswers && result.questions.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div
                role="tablist"
                aria-label="Lọc câu hỏi theo kết quả"
                className="flex flex-wrap items-center gap-2"
              >
                {(
                  [
                    {
                      key: "all",
                      label: "Tất cả",
                      count: partitioned.all.length,
                      activeClass:
                        "border-blue-300/80 bg-blue-500/15 text-blue-700 shadow-sm dark:border-blue-500/50 dark:bg-blue-500/20 dark:text-blue-200",
                    },
                    {
                      key: "wrong",
                      label: "Câu sai",
                      count: partitioned.wrong.length,
                      activeClass:
                        "border-rose-300/80 bg-rose-500/15 text-rose-700 shadow-sm dark:border-rose-500/50 dark:bg-rose-500/20 dark:text-rose-200",
                    },
                    {
                      key: "correct",
                      label: "Câu đúng",
                      count: partitioned.correct.length,
                      activeClass:
                        "border-emerald-300/80 bg-emerald-500/15 text-emerald-700 shadow-sm dark:border-emerald-500/50 dark:bg-emerald-500/20 dark:text-emerald-200",
                    },
                  ] as const
                ).map((tab) => {
                  const isActive = filter === tab.key && !practiceActive;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => {
                        setPracticeActive(false);
                        setFilter(tab.key);
                      }}
                      className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-full border px-4 py-2 text-sm font-medium backdrop-blur-md transition ${
                        isActive
                          ? tab.activeClass
                          : "border-slate-200/80 bg-white/70 text-slate-600 hover:bg-white dark:border-slate-700/80 dark:bg-slate-900/60 dark:text-slate-300 dark:hover:bg-slate-800/80"
                      }`}
                    >
                      <span>{tab.label}</span>
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-xs font-semibold ${
                          isActive
                            ? "bg-white/70 dark:bg-slate-950/40"
                            : "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400"
                        }`}
                      >
                        {tab.count}
                      </span>
                    </button>
                  );
                })}
              </div>

              {practiceQuestions.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    if (!practiceActive) {
                      resetPracticeRound();
                      setPracticeActive(true);
                    } else {
                      setPracticeActive(false);
                    }
                  }}
                  className={`inline-flex min-h-11 items-center gap-2 rounded-full border px-4 py-2 text-sm font-semibold backdrop-blur-md transition ${
                    practiceActive
                      ? "border-indigo-400 bg-indigo-600 text-white shadow-sm dark:border-indigo-400 dark:bg-indigo-500"
                      : "border-indigo-300/80 bg-indigo-500/15 text-indigo-700 hover:bg-indigo-500/25 dark:border-indigo-400/40 dark:bg-indigo-500/20 dark:text-indigo-200 dark:hover:bg-indigo-500/30"
                  }`}
                >
                  <RotateCcw className="h-4 w-4" />
                  <span>Luyện lại câu sai ({practiceQuestions.length} câu)</span>
                </button>
              )}
            </div>
          )}

          {practiceActive && practiceQuestions.length > 0 ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-indigo-200/80 bg-indigo-50/85 p-4 dark:border-indigo-500/30 dark:bg-indigo-950/45">
                <div className="space-y-0.5">
                  <div className="text-sm font-bold text-indigo-950 dark:text-indigo-100">
                    Chế độ luyện tập — không ảnh hưởng điểm thi chính thức
                  </div>
                  <div className="text-xs text-indigo-700 dark:text-indigo-300">
                    Đã làm đúng {practiceCorrectCount} / {practiceQuestions.length} câu
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={resetPracticeRound}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-indigo-300 bg-white px-3.5 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-50 dark:border-indigo-400/40 dark:bg-slate-900 dark:text-indigo-200 dark:hover:bg-slate-800"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Làm lại lượt luyện
                  </button>
                  <button
                    type="button"
                    onClick={() => setPracticeActive(false)}
                    className="inline-flex min-h-11 items-center rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    Thoát luyện tập
                  </button>
                </div>
              </div>

              {practiceQuestions.map(({ question: q, index: idx }) => {
                const questionNumber = q.displayIndex ?? q.orderIndex ?? idx + 1;
                const draft = practiceAnswers[q.id];
                const feedback = practiceChecked[q.id];
                const isRevealed = Boolean(practiceRevealed[q.id]);

                const mcqOpts = Array.isArray(q.options)
                  ? (q.options as Array<{ key: string; html: string }>)
                  : [];
                const displayMap =
                  q.type === "MCQ"
                    ? buildMcqDisplayLabelMap(
                        mcqOpts,
                        q.optionOrder ?? undefined
                      )
                    : new Map<string, string>();
                const orderedMcqOpts =
                  q.type === "MCQ" &&
                  Array.isArray(q.optionOrder) &&
                  q.optionOrder.length > 0
                    ? [
                        ...q.optionOrder
                          .map((k) =>
                            mcqOpts.find(
                              (o) => o.key.toUpperCase() === k.toUpperCase()
                            )
                          )
                          .filter(Boolean) as Array<{ key: string; html: string }>,
                        ...mcqOpts.filter(
                          (o) =>
                            !q.optionOrder!.some(
                              (k) => k.toUpperCase() === o.key.toUpperCase()
                            )
                        ),
                      ]
                    : mcqOpts;

                const { keys: tfKeys } =
                  q.type === "TRUE_FALSE"
                    ? resolvePracticeExpectedTrueFalse(q)
                    : { keys: [] };
                const tfOpts = Array.isArray(q.options)
                  ? (q.options as Array<{ key: string; html: string }>)
                  : [];
                const tfDraftMap =
                  draft && typeof draft === "object" && !Array.isArray(draft)
                    ? (draft as Record<string, boolean>)
                    : {};

                return (
                  <div
                    key={`practice-${q.id}`}
                    className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-900"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                          Câu {questionNumber}
                        </span>
                        <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                          {QUESTION_TYPE_LABEL[q.type] ?? q.type}
                        </span>
                      </div>
                      {feedback && (
                        <span
                          className={`rounded-full px-3 py-0.5 text-xs font-semibold ${
                            feedback.isCorrect
                              ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                              : "bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300"
                          }`}
                        >
                          {feedback.isCorrect ? "Chính xác!" : "Chưa đúng, thử lại!"}
                        </span>
                      )}
                    </div>

                    {q.promptHtml && (
                      <div
                        className="prose prose-sm max-w-none text-slate-800 dark:prose-invert dark:text-slate-200 [&_img]:my-2 [&_img]:max-h-64 [&_img]:rounded"
                        dangerouslySetInnerHTML={{
                          __html: renderLatexHtml(q.promptHtml),
                        }}
                      />
                    )}

                    {q.type === "MCQ" && (
                      <div className="grid gap-2 sm:grid-cols-2">
                        {orderedMcqOpts.map((opt) => {
                          const selected =
                            typeof draft === "string" &&
                            draft.toUpperCase() === opt.key.toUpperCase();
                          const shownLetter =
                            displayMap.get(opt.key.trim().toUpperCase()) ?? opt.key;
                          const isCheckedSelected = selected && feedback;
                          return (
                            <button
                              key={opt.key}
                              type="button"
                              onClick={() => {
                                setPracticeAnswers((prev) => ({
                                  ...prev,
                                  [q.id]: opt.key,
                                }));
                                setPracticeChecked((prev) => ({
                                  ...prev,
                                  [q.id]: checkPracticeAnswer(q, opt.key),
                                }));
                              }}
                              className={`flex min-h-11 items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-left text-sm transition ${
                                isCheckedSelected
                                  ? feedback.isCorrect
                                    ? "border-emerald-400 bg-emerald-50 text-emerald-900 dark:border-emerald-500/60 dark:bg-emerald-950/50 dark:text-emerald-100"
                                    : "border-rose-400 bg-rose-50 text-rose-900 dark:border-rose-500/60 dark:bg-rose-950/50 dark:text-rose-100"
                                  : selected
                                    ? "border-blue-400 bg-blue-50 text-blue-900 dark:border-sky-400/60 dark:bg-sky-950/40 dark:text-sky-100"
                                    : "border-slate-200 bg-slate-50/70 text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-200 dark:hover:bg-slate-800"
                              }`}
                            >
                              <span className="mt-0.5 font-bold">{shownLetter}.</span>
                              <span
                                className="min-w-0 flex-1 [&_p]:m-0 [&_p]:inline"
                                dangerouslySetInnerHTML={{
                                  __html: renderLatexHtml(opt.html),
                                }}
                              />
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {q.type === "TRUE_FALSE" && (
                      <div className="space-y-2">
                        {tfKeys.map((k) => {
                          const opt = tfOpts.find(
                            (o) => o.key.trim().toLowerCase() === k
                          );
                          const val = tfDraftMap[k];
                          const setChoice = (choice: boolean) => {
                            setPracticeAnswers((prev) => ({
                              ...prev,
                              [q.id]: {
                                ...(typeof prev[q.id] === "object" && prev[q.id]
                                  ? (prev[q.id] as Record<string, boolean>)
                                  : {}),
                                [k]: choice,
                              },
                            }));
                          };
                          return (
                            <div
                              key={k}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 dark:border-slate-700 dark:bg-slate-800/60"
                            >
                              <div className="flex min-w-0 flex-1 items-start gap-2 text-sm text-slate-800 dark:text-slate-200">
                                <span className="font-semibold">{k})</span>
                                <span
                                  className="min-w-0 flex-1 [&_p]:m-0 [&_p]:inline"
                                  dangerouslySetInnerHTML={{
                                    __html: renderLatexHtml(opt?.html ?? ""),
                                  }}
                                />
                              </div>
                              <div className="flex shrink-0 items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setChoice(true)}
                                  className={`min-h-10 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                                    val === true
                                      ? "border-blue-500 bg-blue-600 text-white"
                                      : "border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                                  }`}
                                >
                                  Đúng
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setChoice(false)}
                                  className={`min-h-10 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                                    val === false
                                      ? "border-blue-500 bg-blue-600 text-white"
                                      : "border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                                  }`}
                                >
                                  Sai
                                </button>
                              </div>
                            </div>
                          );
                        })}
                        <button
                          type="button"
                          onClick={() =>
                            setPracticeChecked((prev) => ({
                              ...prev,
                              [q.id]: checkPracticeAnswer(q, practiceAnswers[q.id]),
                            }))
                          }
                          className="inline-flex min-h-11 items-center rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
                        >
                          Kiểm tra câu này
                        </button>
                      </div>
                    )}

                    {q.type === "SHORT_ANSWER" && (
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          value={typeof draft === "string" ? draft : ""}
                          onChange={(e) =>
                            setPracticeAnswers((prev) => ({
                              ...prev,
                              [q.id]: e.target.value,
                            }))
                          }
                          placeholder="Nhập đáp án của bạn..."
                          className="min-h-11 min-w-[200px] flex-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-400"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setPracticeChecked((prev) => ({
                              ...prev,
                              [q.id]: checkPracticeAnswer(q, practiceAnswers[q.id]),
                            }))
                          }
                          className="inline-flex min-h-11 items-center rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
                        >
                          Kiểm tra
                        </button>
                      </div>
                    )}

                    {feedback?.hint && (
                      <p className="text-xs font-medium text-amber-700 dark:text-amber-300">
                        {feedback.hint}
                      </p>
                    )}

                    <div>
                      <button
                        type="button"
                        onClick={() =>
                          setPracticeRevealed((prev) => ({
                            ...prev,
                            [q.id]: !prev[q.id],
                          }))
                        }
                        className="inline-flex min-h-11 items-center rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        {isRevealed ? "Ẩn đáp án & lời giải" : "Xem đáp án & lời giải"}
                      </button>

                      {isRevealed && (
                        <div className="mt-2.5 space-y-2">
                          <AnswerResultDisplay
                            type={q.type}
                            options={q.options}
                            optionOrder={q.optionOrder ?? undefined}
                            studentAnswer={draft ?? null}
                            correctAnswer={q.correctAnswer}
                            showCorrectAnswer
                          />
                          {q.explanationHtml && (
                            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-700 sm:text-sm dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-200">
                              <div className="mb-1 font-semibold text-slate-800 dark:text-slate-100">
                                Lời giải:
                              </div>
                              <div
                                className="prose prose-sm max-w-none text-slate-700 dark:prose-invert dark:text-slate-200 [&_img]:my-2 [&_img]:max-h-64 [&_img]:rounded"
                                dangerouslySetInnerHTML={{
                                  __html: renderLatexHtml(q.explanationHtml),
                                }}
                              />
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : result.questions.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-500 shadow-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400">
              Không có câu hỏi nào để hiển thị.
            </div>
          ) : filteredQuestions.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-600 shadow-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
              {filter === "wrong"
                ? "Không có câu sai — làm tốt lắm!"
                : "Chưa có câu trả lời đúng."}
            </div>
          ) : (
            filteredQuestions.map(({ question: q, index: idx }) => {
              const questionNumber = q.displayIndex ?? idx + 1;
              return (
              <div
                key={q.id}
                className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-900"
              >
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      Câu {questionNumber}
                    </span>
                    <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      {QUESTION_TYPE_LABEL[q.type] ?? q.type}
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      ({q.points} điểm)
                    </span>
                  </div>

                  {result.canViewScore && (
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                        q.isCorrect === true
                          ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                          : q.isCorrect === false
                            ? "bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300"
                            : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                      }`}
                    >
                      {q.pointsEarned !== null
                        ? `${q.pointsEarned}/${q.points} đ`
                        : "Chờ chấm"}
                    </span>
                  )}
                </div>

                {q.promptHtml && (
                  <div
                    className="prose prose-sm max-w-none text-slate-800 dark:prose-invert dark:text-slate-200 [&_img]:my-2 [&_img]:max-h-64 [&_img]:rounded"
                    dangerouslySetInnerHTML={{
                      __html: renderLatexHtml(q.promptHtml),
                    }}
                  />
                )}

                <AnswerResultDisplay
                  type={q.type}
                  options={q.options}
                  optionOrder={q.optionOrder ?? undefined}
                  studentAnswer={q.studentAnswer}
                  correctAnswer={q.correctAnswer}
                  showCorrectAnswer={result.canViewAnswers}
                />

                {q.teacherFeedback && (
                  <div className="mt-2.5 rounded-lg border border-blue-100 bg-blue-50 px-3 py-2 text-xs text-blue-800 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-200">
                    <span className="font-semibold">Nhận xét giáo viên: </span>
                    {q.teacherFeedback}
                  </div>
                )}

                {q.explanationHtml && (
                  <div className="mt-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-700 sm:text-sm dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-200">
                    <div className="mb-1 font-semibold text-slate-800 dark:text-slate-100">
                      Lời giải:
                    </div>
                    <div
                      className="prose prose-sm max-w-none text-slate-700 dark:prose-invert dark:text-slate-200 [&_img]:my-2 [&_img]:max-h-64 [&_img]:rounded"
                      dangerouslySetInnerHTML={{
                        __html: renderLatexHtml(q.explanationHtml),
                      }}
                    />
                  </div>
                )}
              </div>
              );
            })
          )}
        </div>
      )}

      {examSlug && (
        <ExamLeaderboard
          slug={examSlug}
          currentAttemptId={currentAttemptId ?? result.attemptId}
        />
      )}
    </div>
  );
}

export default AttemptResultView;
