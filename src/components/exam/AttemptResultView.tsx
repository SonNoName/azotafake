"use client";

import { useMemo, useState } from "react";
import "katex/dist/katex.min.css";
import { CheckCircle2, RotateCcw } from "lucide-react";
import { AnswerResultDisplay } from "@/components/exam/AnswerResultDisplay";
import { ExamLeaderboard } from "@/components/exam/ExamLeaderboard";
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
  const partitioned = useMemo(
    () => partitionResultQuestions(result.questions, result.canViewScore),
    [result.questions, result.canViewScore]
  );
  const filteredQuestions = partitioned[filter];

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
                const isActive = filter === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setFilter(tab.key)}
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
          )}

          {result.questions.length === 0 ? (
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
              const extendedQ = q as VisibleQuestionResult & {
                displayIndex?: number;
                optionOrder?: string[];
              };
              const questionNumber = extendedQ.displayIndex ?? idx + 1;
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
                  optionOrder={extendedQ.optionOrder}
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
