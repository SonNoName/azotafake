import { prisma } from "@/lib/db";
import { gradeAttemptAnswers } from "@/lib/grading";
import type { ExamScoringConfig, QuestionType, TrueFalseScoringMode } from "@/lib/types/exam";

export const NETWORK_GRACE_MS = 30_000;

export async function lockAttemptRowTx(tx: unknown, attemptId: string): Promise<void> {
  const client = tx as {
    $queryRaw?: (strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown>;
  };
  if (typeof client?.$queryRaw === "function") {
    await client.$queryRaw`SELECT id FROM "ExamAttempt" WHERE id = ${attemptId} FOR UPDATE`;
  }
}

export function orderQuestionsForAttemptResult<
  T extends { id: string; type: string; options: unknown },
>(questions: T[], optionOrder: unknown): T[] {
  const optOrderRecord =
    optionOrder && typeof optionOrder === "object" && !Array.isArray(optionOrder)
      ? (optionOrder as Record<string, unknown>)
      : null;
  if (!optOrderRecord) return questions;

  return questions.map((q) => {
    if (q.type !== "MCQ" || !Array.isArray(q.options)) return q;
    const keys = optOrderRecord[q.id];
    if (!Array.isArray(keys) || keys.length === 0) return q;

    const byKey = new Map<string, unknown>();
    for (const item of q.options) {
      if (item && typeof item === "object" && "key" in item) {
        byKey.set(String((item as { key: unknown }).key), item);
      }
    }
    const reorderedOpts: unknown[] = [];
    const seenKeys = new Set<string>();
    for (const rawKey of keys) {
      const k = String(rawKey);
      const opt = byKey.get(k);
      if (opt && !seenKeys.has(k)) {
        reorderedOpts.push(opt);
        seenKeys.add(k);
      }
    }
    for (const item of q.options) {
      const k =
        item && typeof item === "object" && "key" in item
          ? String((item as { key: unknown }).key)
          : "";
      if (!k || !seenKeys.has(k)) {
        reorderedOpts.push(item);
      }
    }
    return { ...q, options: reorderedOpts };
  });
}

function stableEquals(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if ((a === undefined || a === null) && (b === undefined || b === null)) return true;
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
}

export interface FinalizeAttemptResult {
  notFound?: true;
  alreadySubmitted: boolean;
  ignoredLateEdits: boolean;
  attempt?: {
    id: string;
    examId: string;
    examCode: string;
    attemptNumber: number;
    status: string;
    startedAt: Date;
    expiresAt: Date;
    submittedAt: Date | null;
    questionOrder: unknown;
    optionOrder: unknown;
    flaggedQuestionIds: unknown;
    autoScore: number | null;
    manualScore: number | null;
    totalScore: number | null;
    violationCount: number;
    exam: {
      id: string;
      title: string;
      mode: string;
      totalPoints: number;
      closeAt: Date | null;
      showScoreMode: string;
      showAnswerMode: string;
      minScoreToViewAnswer: number | null;
      hideWrongAnswers: boolean;
      scoringConfig: unknown;
      trueFalseScoringMode: string;
      questions: Array<{
        id: string;
        sectionId: string | null;
        orderIndex: number;
        type: string;
        promptHtml: string;
        points: number;
        options: unknown;
        correctAnswer: unknown;
        explanationHtml: string | null;
      }>;
    };
    answers: Array<{
      questionId: string;
      answerData: unknown;
      isCorrect: boolean | null;
      pointsEarned: number | null;
      teacherFeedback?: string | null;
    }>;
  };
}

/**
 * Atomically locks and finalizes an `IN_PROGRESS` exam attempt inside one DB transaction.
 * Enforces `expiresAt + NETWORK_GRACE_MS` (30s): past grace, late client edits are ignored
 * and only server-saved answers are graded. Caps `submittedAt` at `expiresAt` when expired
 * so lazy finalization never inflates leaderboard duration.
 */
export async function finalizeAttemptTx(opts: {
  attemptId: string;
  finalAnswers?: Record<string, unknown>;
  now?: Date;
}): Promise<FinalizeAttemptResult> {
  const { attemptId, finalAnswers, now = new Date() } = opts;

  try {
    return await prisma.$transaction(async (tx) => {
      await lockAttemptRowTx(tx, attemptId);

      const attempt = await tx.examAttempt.findUnique({
        where: { id: attemptId },
        include: {
          exam: { include: { questions: { orderBy: { orderIndex: "asc" } } } },
          answers: true,
        },
      });

      if (!attempt) {
        return { notFound: true, alreadySubmitted: false, ignoredLateEdits: false };
      }

      if (attempt.status !== "IN_PROGRESS") {
        return { attempt, alreadySubmitted: true, ignoredLateEdits: false };
      }

      const exam = attempt.exam;
      const isPastGrace =
        now.getTime() > attempt.expiresAt.getTime() + NETWORK_GRACE_MS;

      const answerMap = new Map<string, unknown>(
        attempt.answers.map((a) => [a.questionId, a.answerData])
      );
      const updatedQuestionIds = new Set<string>();
      let ignoredLateEdits = false;

      if (finalAnswers && typeof finalAnswers === "object") {
        const qIds = new Set(exam.questions.map((q) => q.id));
        if (isPastGrace) {
          for (const [qid, data] of Object.entries(finalAnswers)) {
            if (!qIds.has(qid)) continue;
            if (!stableEquals(answerMap.get(qid), data)) {
              ignoredLateEdits = true;
              break;
            }
          }
        } else {
          for (const [qid, data] of Object.entries(finalAnswers)) {
            if (!qIds.has(qid)) continue;
            answerMap.set(qid, data);
            updatedQuestionIds.add(qid);
          }
        }
      }

      const scoringConfig = (exam.scoringConfig as ExamScoringConfig | null) ?? null;
      const graded = gradeAttemptAnswers(
        exam.questions.map((q) => ({
          id: q.id,
          type: q.type as QuestionType,
          points: q.points,
          options: q.options,
          correctAnswer: q.correctAnswer,
        })),
        answerMap,
        {
          trueFalseMode: exam.trueFalseScoringMode as TrueFalseScoringMode,
          scoringConfig,
        }
      );

      let autoScore = graded.autoScore;
      const scale = scoringConfig?.targetScale;
      const factor =
        scale && graded.maxAutoScore > 0 && !graded.hasPendingEssay
          ? scale / graded.maxAutoScore
          : 1;
      if (factor !== 1) autoScore = Math.round(autoScore * factor * 100) / 100;

      const nextStatus = graded.hasPendingEssay ? "SUBMITTED" : "GRADED";
      const submittedAt =
        now.getTime() > attempt.expiresAt.getTime() ? attempt.expiresAt : now;

      await tx.examAttempt.update({
        where: { id: attemptId, status: "IN_PROGRESS" },
        data: {
          status: nextStatus,
          submittedAt,
          autoScore,
          manualScore: graded.hasPendingEssay ? null : 0,
          totalScore: graded.hasPendingEssay ? null : autoScore,
        },
      });

      await Promise.all(
        graded.questionResults.map((r) => {
          const answerData = (answerMap.get(r.questionId) ?? null) as never;
          return tx.examAnswer.upsert({
            where: {
              attemptId_questionId: {
                attemptId,
                questionId: r.questionId,
              },
            },
            create: {
              attemptId,
              questionId: r.questionId,
              answerData,
              isCorrect: r.isCorrect,
              pointsEarned: r.pointsEarned,
            },
            update: {
              ...(updatedQuestionIds.has(r.questionId) ? { answerData } : {}),
              isCorrect: r.isCorrect,
              pointsEarned: r.pointsEarned,
            },
          });
        })
      );

      const fresh = await tx.examAttempt.findUniqueOrThrow({
        where: { id: attemptId },
        include: {
          exam: { include: { questions: { orderBy: { orderIndex: "asc" } } } },
          answers: true,
        },
      });

      return { attempt: fresh, alreadySubmitted: false, ignoredLateEdits };
    });
  } catch (err) {
    const code = (err as { code?: string } | null)?.code;
    if (code === "P2025") {
      const existing = await prisma.examAttempt.findUnique({
        where: { id: attemptId },
        include: {
          exam: { include: { questions: { orderBy: { orderIndex: "asc" } } } },
          answers: true,
        },
      });
      if (existing && existing.status !== "IN_PROGRESS") {
        return { attempt: existing, alreadySubmitted: true, ignoredLateEdits: false };
      }
    }
    throw err;
  }
}

/**
 * Lazily finalizes any expired `IN_PROGRESS` attempts past the 30s grace window
 * matching the supplied filter. Safe no-op on partial unit-test mocks.
 */
export async function finalizeExpiredAttempts(
  where: {
    examId?: string | { in: string[] };
    studentId?: string | { in: string[] };
    guestToken?: string;
  },
  now: Date = new Date()
): Promise<number> {
  if (
    typeof prisma?.examAttempt?.findMany !== "function" ||
    typeof prisma?.$transaction !== "function"
  ) {
    return 0;
  }

  const cutoff = new Date(now.getTime() - NETWORK_GRACE_MS);
  const candidates = await prisma.examAttempt.findMany({
    where: {
      ...where,
      status: "IN_PROGRESS",
      expiresAt: { lte: cutoff },
    },
    select: { id: true, status: true, expiresAt: true },
    take: 50,
  });

  if (!Array.isArray(candidates) || candidates.length === 0) return 0;

  let finalized = 0;
  for (const cand of candidates) {
    if (cand.status !== "IN_PROGRESS" || !cand.expiresAt) continue;
    const expMs = new Date(cand.expiresAt).getTime();
    if (!Number.isFinite(expMs) || expMs > cutoff.getTime()) continue;
    const res = await finalizeAttemptTx({ attemptId: cand.id, now });
    if (!res.notFound && !res.alreadySubmitted) {
      finalized += 1;
    }
  }
  return finalized;
}
