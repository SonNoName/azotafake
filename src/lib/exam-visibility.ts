import type { ExamScoringConfig, QuestionType } from "@/lib/types/exam";

export type ShowScoreModeValue = "NEVER" | "AFTER_SUBMIT" | "AFTER_CLOSE";
export type ShowAnswerModeValue =
  | "NEVER"
  | "AFTER_SUBMIT"
  | "AFTER_CLOSE"
  | "MIN_SCORE";
export type AttemptStatusValue = "IN_PROGRESS" | "SUBMITTED" | "GRADED";

export interface VisibilityExamConfig {
  id?: string;
  title?: string;
  mode?: "PARSED" | "PDF_SHEET" | string;
  totalPoints?: number;
  scoringConfig?: unknown;
  closeAt?: Date | string | null;
  showScoreMode: ShowScoreModeValue;
  showAnswerMode: ShowAnswerModeValue;
  minScoreToViewAnswer?: number | null;
  hideWrongAnswers?: boolean;
  questions?: VisibilityQuestionInput[];
}

export function resolveExamMaxPoints(
  exam: { totalPoints?: number | null; scoringConfig?: unknown },
  fallback = 10
): number {
  const cfg = (exam.scoringConfig as ExamScoringConfig | null | undefined) ?? null;
  const scale = cfg?.targetScale;
  if (typeof scale === "number" && Number.isFinite(scale) && scale > 0) {
    return scale;
  }
  if (
    typeof exam.totalPoints === "number" &&
    Number.isFinite(exam.totalPoints) &&
    exam.totalPoints > 0
  ) {
    return exam.totalPoints;
  }
  return exam.totalPoints ?? fallback;
}

export interface VisibilityQuestionInput {
  id: string;
  sectionId?: string | null;
  orderIndex: number;
  type: QuestionType | string;
  promptHtml: string;
  points: number;
  options?: unknown;
  correctAnswer?: unknown;
  explanationHtml?: string | null;
}

export interface VisibilityAnswerInput {
  questionId: string;
  answerData: unknown;
  isCorrect?: boolean | null;
  pointsEarned?: number | null;
  teacherFeedback?: string | null;
}

export interface VisibilityAttemptInput {
  id: string;
  examCode?: string;
  attemptNumber?: number;
  status: AttemptStatusValue | string;
  startedAt?: Date | string;
  expiresAt?: Date | string;
  submittedAt?: Date | string | null;
  questionOrder?: unknown;
  optionOrder?: unknown;
  flaggedQuestionIds?: unknown;
  autoScore?: number | null;
  manualScore?: number | null;
  totalScore?: number | null;
  violationCount?: number;
  answers?: VisibilityAnswerInput[];
}

export interface SafeInProgressQuestion {
  id: string;
  sectionId: string | null;
  orderIndex: number;
  type: QuestionType | string;
  promptHtml: string;
  points: number;
  options: unknown;
}

export interface VisibleQuestionResult {
  id: string;
  sectionId: string | null;
  orderIndex: number;
  displayIndex?: number;
  optionOrder?: string[] | null;
  type: QuestionType | string;
  promptHtml: string;
  points: number;
  options: unknown;
  studentAnswer: unknown;
  isCorrect: boolean | null;
  pointsEarned: number | null;
  teacherFeedback: string | null;
  correctAnswer?: unknown;
  explanationHtml?: string | null;
}

export interface VisibleAttemptResult {
  attemptId: string;
  examCode: string;
  attemptNumber: number;
  status: string;
  submittedAt: string | null;
  canViewScore: boolean;
  canViewAnswers: boolean;
  scoreHiddenReason: string | null;
  answerHiddenReason: string | null;
  autoScore: number | null;
  manualScore: number | null;
  totalScore: number | null;
  maxPoints: number;
  violationCount: number;
  hiddenWrongCount: number;
  optionOrder?: Record<string, string[]>;
  questions: VisibleQuestionResult[];
}

/**
 * Unified rule deciding whether a student/guest may view a completed score.
 * In `AFTER_CLOSE` mode, missing/invalid `closeAt` stays hidden (`false`).
 */
export function canStudentViewScore(
  exam: {
    showScoreMode: ShowScoreModeValue | string;
    closeAt?: Date | string | null;
  },
  now: Date = new Date()
): { canViewScore: boolean; scoreHiddenReason: string | null } {
  switch (exam.showScoreMode) {
    case "AFTER_SUBMIT":
      return { canViewScore: true, scoreHiddenReason: null };
    case "AFTER_CLOSE": {
      const closeAtDate = exam.closeAt ? new Date(exam.closeAt) : null;
      const isClosed =
        closeAtDate !== null &&
        !Number.isNaN(closeAtDate.getTime()) &&
        closeAtDate.getTime() <= now.getTime();
      if (isClosed) {
        return { canViewScore: true, scoreHiddenReason: null };
      }
      return {
        canViewScore: false,
        scoreHiddenReason: "Điểm sẽ được công bố sau khi đề thi kết thúc.",
      };
    }
    case "NEVER":
    default:
      return {
        canViewScore: false,
        scoreHiddenReason: "Giáo viên đã ẩn điểm bài thi này.",
      };
  }
}

function stripOptionSecrets(options: unknown): unknown {
  if (!Array.isArray(options)) return options ?? null;
  return options.map((item) => {
    if (item && typeof item === "object") {
      const rec = item as Record<string, unknown>;
      // Never leak TrueFalseSubItem.isTrue during IN_PROGRESS or when answers are hidden
      if ("isTrue" in rec) {
        const { isTrue: _omitted, ...safeRest } = rec;
        void _omitted;
        return safeRest;
      }
      return { ...rec };
    }
    return item;
  });
}

function extractOptionOrderMap(
  rawOptionOrder: unknown
): Record<string, string[]> {
  if (!rawOptionOrder || typeof rawOptionOrder !== "object" || Array.isArray(rawOptionOrder)) {
    return {};
  }
  const out: Record<string, string[]> = {};
  for (const [qId, val] of Object.entries(rawOptionOrder as Record<string, unknown>)) {
    if (Array.isArray(val) && val.length > 0) {
      out[qId] = val.map((k) => String(k));
    }
  }
  return out;
}

function resolveQuestionOptionKeys(
  q: VisibilityQuestionInput,
  optionOrderMap: Record<string, string[]>
): string[] | null {
  if (q.type !== "MCQ") return null;
  if (Array.isArray(optionOrderMap[q.id]) && optionOrderMap[q.id].length > 0) {
    return optionOrderMap[q.id];
  }
  if (Array.isArray(q.options)) {
    const keys = q.options
      .map((item) =>
        item && typeof item === "object" && "key" in item
          ? String((item as { key: unknown }).key)
          : ""
      )
      .filter(Boolean);
    return keys.length > 0 ? keys : null;
  }
  return null;
}

/**
 * Strips `correctAnswer`, `explanationHtml`, and `options[].isTrue` from questions
 * so secret answer keys are NEVER transmitted while an attempt is `IN_PROGRESS`.
 */
export function stripSecretsForInProgress(
  questions: VisibilityQuestionInput[]
): SafeInProgressQuestion[] {
  return questions.map((q) => ({
    id: q.id,
    sectionId: q.sectionId ?? null,
    orderIndex: q.orderIndex,
    type: q.type,
    promptHtml: q.promptHtml,
    points: q.points,
    options: stripOptionSecrets(q.options),
  }));
}

/**
 * Filters a completed (or in-progress) attempt payload for the student viewer,
 * strictly enforcing `showScoreMode`, `showAnswerMode` (`MIN_SCORE`, `AFTER_CLOSE`),
 * and `hideWrongAnswers`.
 */
export function filterAttemptResultForViewer(
  exam: VisibilityExamConfig,
  attempt: VisibilityAttemptInput,
  now: Date = new Date()
): VisibleAttemptResult {
  const questions = exam.questions ?? [];
  const rawQuestionSum = questions.reduce((sum, q) => sum + (q.points || 0), 0);
  const maxPoints = resolveExamMaxPoints(exam, rawQuestionSum);
  const optionOrderMap = extractOptionOrderMap(attempt.optionOrder);

  const submittedAtStr = attempt.submittedAt
    ? attempt.submittedAt instanceof Date
      ? attempt.submittedAt.toISOString()
      : String(attempt.submittedAt)
    : null;

  if (attempt.status === "IN_PROGRESS") {
    const safeQs = stripSecretsForInProgress(questions);
    const answerMap = new Map(
      (attempt.answers ?? []).map((a) => [a.questionId, a])
    );
    return {
      attemptId: attempt.id,
      examCode: attempt.examCode || "101",
      attemptNumber: attempt.attemptNumber ?? 1,
      status: attempt.status,
      submittedAt: null,
      canViewScore: false,
      canViewAnswers: false,
      scoreHiddenReason: "Bài thi chưa được nộp.",
      answerHiddenReason: "Đáp án không hiển thị khi đang làm bài.",
      autoScore: null,
      manualScore: null,
      totalScore: null,
      maxPoints,
      violationCount: attempt.violationCount ?? 0,
      hiddenWrongCount: 0,
      optionOrder: optionOrderMap,
      questions: safeQs.map((q, idx) => ({
        ...q,
        displayIndex: idx + 1,
        optionOrder: resolveQuestionOptionKeys(q, optionOrderMap),
        studentAnswer: answerMap.get(q.id)?.answerData ?? null,
        isCorrect: null,
        pointsEarned: null,
        teacherFeedback: null,
      })),
    };
  }

  const closeAtDate = exam.closeAt ? new Date(exam.closeAt) : null;
  const isExamClosed =
    closeAtDate !== null &&
    !Number.isNaN(closeAtDate.getTime()) &&
    closeAtDate.getTime() <= now.getTime();

  const effectiveScore =
    attempt.totalScore ??
    (attempt.autoScore != null
      ? attempt.autoScore + (attempt.manualScore ?? 0)
      : 0);

  // 1. Score visibility (shared helper)
  const { canViewScore, scoreHiddenReason } = canStudentViewScore(exam, now);

  // 2. Answer & explanation visibility
  let canViewAnswers = false;
  let answerHiddenReason: string | null = null;

  switch (exam.showAnswerMode) {
    case "AFTER_SUBMIT":
      canViewAnswers = true;
      break;
    case "AFTER_CLOSE":
      canViewAnswers = isExamClosed;
      if (!canViewAnswers) {
        answerHiddenReason = "Đáp án và lời giải sẽ hiển thị sau khi đề thi đóng.";
      }
      break;
    case "MIN_SCORE": {
      const threshold = exam.minScoreToViewAnswer ?? 0;
      canViewAnswers = effectiveScore >= threshold;
      if (!canViewAnswers) {
        answerHiddenReason = `Cần đạt tối thiểu ${threshold} điểm để xem đáp án chi tiết.`;
      }
      break;
    }
    case "NEVER":
    default:
      canViewAnswers = false;
      answerHiddenReason = "Giáo viên không mở xem đáp án cho đề thi này.";
      break;
  }

  // Order questions by attempt's frozen questionOrder if present, else orderIndex
  const answerMap = new Map(
    (attempt.answers ?? []).map((a) => [a.questionId, a])
  );
  const qById = new Map(questions.map((q) => [q.id, q]));
  let orderedQuestions: VisibilityQuestionInput[] = [];

  if (Array.isArray(attempt.questionOrder) && attempt.questionOrder.length > 0) {
    for (const qId of attempt.questionOrder) {
      const found = qById.get(String(qId));
      if (found) orderedQuestions.push(found);
    }
    // Append any questions missing from questionOrder
    for (const q of questions) {
      if (!orderedQuestions.some((oq) => oq.id === q.id)) {
        orderedQuestions.push(q);
      }
    }
  } else {
    orderedQuestions = [...questions].sort((a, b) => a.orderIndex - b.orderIndex);
  }

  let hiddenWrongCount = 0;
  const visibleQuestions: VisibleQuestionResult[] = [];

  for (let i = 0; i < orderedQuestions.length; i++) {
    const q = orderedQuestions[i];
    const displayIndex = i + 1;
    const ans = answerMap.get(q.id);
    const isQuestionCorrect =
      ans?.isCorrect === true ||
      (typeof ans?.pointsEarned === "number" &&
        q.points > 0 &&
        ans.pointsEarned >= q.points - 1e-6);

    // Enforce hideWrongAnswers: omit questions the student did not answer completely right
    // (keep ESSAY questions that are still awaiting manual teacher grading only if not explicitly marked wrong)
    if (exam.hideWrongAnswers) {
      const isPendingEssay =
        q.type === "ESSAY" && ans?.pointsEarned == null && ans?.isCorrect == null;
      if (!isQuestionCorrect && !isPendingEssay) {
        hiddenWrongCount += 1;
        continue;
      }
    }

    const item: VisibleQuestionResult = {
      id: q.id,
      sectionId: q.sectionId ?? null,
      orderIndex: q.orderIndex,
      displayIndex,
      optionOrder: resolveQuestionOptionKeys(q, optionOrderMap),
      type: q.type,
      promptHtml: q.promptHtml,
      points: q.points,
      options: canViewAnswers ? q.options ?? null : stripOptionSecrets(q.options),
      studentAnswer: ans?.answerData ?? null,
      isCorrect: canViewScore ? (ans?.isCorrect ?? null) : null,
      pointsEarned: canViewScore ? (ans?.pointsEarned ?? null) : null,
      teacherFeedback: ans?.teacherFeedback ?? null,
    };

    if (canViewAnswers) {
      item.correctAnswer = q.correctAnswer ?? null;
      item.explanationHtml = q.explanationHtml ?? null;
    }

    visibleQuestions.push(item);
  }

  return {
    attemptId: attempt.id,
    examCode: attempt.examCode || "101",
    attemptNumber: attempt.attemptNumber ?? 1,
    status: attempt.status,
    submittedAt: submittedAtStr,
    canViewScore,
    canViewAnswers,
    scoreHiddenReason,
    answerHiddenReason,
    autoScore: canViewScore ? (attempt.autoScore ?? null) : null,
    manualScore: canViewScore ? (attempt.manualScore ?? null) : null,
    totalScore: canViewScore ? (attempt.totalScore ?? effectiveScore) : null,
    maxPoints,
    violationCount: attempt.violationCount ?? 0,
    hiddenWrongCount,
    optionOrder: optionOrderMap,
    questions: visibleQuestions,
  };
}
