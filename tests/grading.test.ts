import { describe, expect, it } from "vitest";
import {
  applyTypeScoringConfig,
  generateBulkQuestions,
  gradeAttemptAnswers,
  hasInvalidDecimalComma,
  normalizeShortAnswer,
} from "@/lib/grading";
import { buildAttemptOrder } from "@/lib/exam-shuffle";
import type { ExamScoringConfig } from "@/lib/types/exam";

describe("normalizeShortAnswer", () => {
  it("normalizes dot decimals, signs, Unicode minus, and whitespace while rejecting comma decimals", () => {
    expect(normalizeShortAnswer(" -1.25 ")).toBe("-1.25");
    expect(normalizeShortAnswer("−1.25")).toBe("-1.25");
    expect(normalizeShortAnswer("–1.250")).toBe("-1.25");
    expect(normalizeShortAnswer("-1.250")).toBe("-1.25");
    expect(normalizeShortAnswer("+2.5")).toBe("2.5");
    expect(normalizeShortAnswer(" -1,25 ")).toBe("-1,25");
    expect(normalizeShortAnswer("−1,25")).toBe("-1,25");
    expect(normalizeShortAnswer("  Hà   Nội ")).toBe("hà nội");
    expect(normalizeShortAnswer("-5/4")).toBe("-5/4");
    expect(normalizeShortAnswer("−5/4")).toBe("-5/4");

    expect(hasInvalidDecimalComma("-1,25")).toBe(true);
    expect(hasInvalidDecimalComma("3,5")).toBe(true);
    expect(hasInvalidDecimalComma("-1.25")).toBe(false);
    expect(hasInvalidDecimalComma("(1, 2)")).toBe(false);
  });
});

describe("generateBulkQuestions & applyTypeScoringConfig", () => {
  it("supports arbitrary question counts (e.g. 120 questions) and configurable option/sub-item counts", () => {
    const mcqs = generateBulkQuestions({
      count: 100,
      type: "MCQ",
      mcqOptionCount: 6, // A..F
      points: 0.2,
    });
    const tfs = generateBulkQuestions({
      count: 20,
      type: "TRUE_FALSE",
      startOrderIndex: 100,
      trueFalseSubItemCount: 5, // a..e
      points: 1.0,
    });

    expect(mcqs).toHaveLength(100);
    expect(mcqs[0].options).toHaveLength(6);
    expect(mcqs[99].orderIndex).toBe(99);
    expect(tfs).toHaveLength(20);
    expect(tfs[0].options).toHaveLength(5);
  });

  it("applies POINTS_PER_QUESTION and TOTAL_FOR_TYPE while preserving untouched per-question overrides", () => {
    const questions = [
      { id: "q1", type: "MCQ" as const, points: 0.25 },
      { id: "q2", type: "MCQ" as const, points: 0.25 },
      { id: "q3", type: "MCQ" as const, points: 0.25 },
      { id: "q4", type: "MCQ" as const, points: 0.25 },
      { id: "q5", type: "TRUE_FALSE" as const, points: 1 },
      { id: "q6", type: "TRUE_FALSE" as const, points: 1 },
      { id: "q7", type: "ESSAY" as const, points: 1.5 }, // custom override
      { id: "q8", type: "ESSAY" as const, points: 3.5 }, // custom override
    ];

    const config: ExamScoringConfig = {
      byType: {
        MCQ: { mode: "TOTAL_FOR_TYPE", value: 6 }, // 6 / 4 = 1.5 each
        TRUE_FALSE: { mode: "POINTS_PER_QUESTION", value: 2 }, // 2 each
        // ESSAY omitted -> keeps 1.5 and 3.5 overrides (total = 15.0)
      },
    };

    const updated = applyTypeScoringConfig(questions, config);
    expect(updated.filter((q) => q.type === "MCQ").map((q) => q.points)).toEqual([
      1.5, 1.5, 1.5, 1.5,
    ]);
    expect(
      updated.filter((q) => q.type === "TRUE_FALSE").map((q) => q.points)
    ).toEqual([2, 2]);
    expect(updated.filter((q) => q.type === "ESSAY").map((q) => q.points)).toEqual([
      1.5, 3.5,
    ]);
    const total = updated.reduce((acc, q) => acc + q.points, 0);
    expect(total).toBe(15);
  });
});

describe("gradeAttemptAnswers", () => {
  const tfQuestion = {
    id: "tf1",
    type: "TRUE_FALSE" as const,
    points: 1.0,
    correctAnswer: { a: true, b: false, c: true, d: false },
  };

  it("grades 2025 MoET TRUE_FALSE in GRADUATED mode (0.1 / 0.25 / 0.5 / 1.0)", () => {
    const cases: Array<[Record<string, boolean>, number, boolean]> = [
      [{ a: false, b: true, c: false, d: true }, 0, false], // 0/4
      [{ a: true, b: true, c: false, d: true }, 0.1, false], // 1/4
      [{ a: true, b: false, c: false, d: true }, 0.25, false], // 2/4
      [{ a: true, b: false, c: true, d: true }, 0.5, false], // 3/4
      [{ a: true, b: false, c: true, d: false }, 1.0, true], // 4/4
    ];

    for (const [ans, expectedPts, expectedCorrect] of cases) {
      const res = gradeAttemptAnswers(
        [tfQuestion],
        new Map([["tf1", ans]]),
        { trueFalseMode: "GRADUATED" }
      );
      expect(res.autoScore).toBe(expectedPts);
      expect(res.questionResults[0].isCorrect).toBe(expectedCorrect);
    }
  });

  it("grades TRUE_FALSE in EQUAL mode and CUSTOM step-map mode", () => {
    const equalRes = gradeAttemptAnswers(
      [{ ...tfQuestion, points: 2.0 }],
      new Map([["tf1", { a: true, b: true, c: false, d: true }]]), // 1/4 correct -> 0.5
      { trueFalseMode: "EQUAL" }
    );
    expect(equalRes.autoScore).toBe(0.5);

    const customRes = gradeAttemptAnswers(
      [{ ...tfQuestion, points: 1.5 }],
      new Map([["tf1", { a: true, b: false, c: true, d: true }]]), // 3/4 correct -> 0.85
      {
        trueFalseMode: "CUSTOM",
        scoringConfig: {
          customTrueFalseSteps: { 1: 0.2, 2: 0.5, 3: 0.85, 4: 1.5 },
        },
      }
    );
    expect(customRes.autoScore).toBe(0.85);
  });

  it("grades MCQ, dot-only SHORT_ANSWER, and leaves ESSAY pending manual grading", () => {
    const questions = [
      { id: "m1", type: "MCQ" as const, points: 0.25, correctAnswer: "B" },
      {
        id: "sa1",
        type: "SHORT_ANSWER" as const,
        points: 0.5,
        correctAnswer: ["-1.25", "-5/4"],
      },
      { id: "es1", type: "ESSAY" as const, points: 2.0, correctAnswer: null },
    ];

    const answers = new Map<string, unknown>([
      ["m1", "b"],
      ["sa1", " -1.25 "],
      ["es1", { text: "Bài làm tự luận của em" }],
    ]);

    const res = gradeAttemptAnswers(questions, answers);
    expect(res.autoScore).toBe(0.75);
    expect(res.maxAutoScore).toBe(0.75);
    expect(res.hasPendingEssay).toBe(true);
    expect(res.questionResults.find((r) => r.questionId === "es1")).toMatchObject({
      isCorrect: null,
      pointsEarned: null,
      maxPoints: 2.0,
    });

    const commaRejected = gradeAttemptAnswers(
      [questions[1]],
      new Map<string, unknown>([["sa1", "-1,25"]])
    );
    expect(commaRejected.autoScore).toBe(0);
    expect(commaRejected.questionResults[0].isCorrect).toBe(false);
  });
});

describe("buildAttemptOrder", () => {
  it("keeps keepTogether section questions contiguous and keeps # locked options fixed", () => {
    const sections = [
      { id: "sec_reading", orderIndex: 0, keepTogether: true },
      { id: "sec_free", orderIndex: 1, keepTogether: false },
    ];
    const questions = [
      { id: "r1", sectionId: "sec_reading", orderIndex: 0, type: "MCQ" as const },
      { id: "r2", sectionId: "sec_reading", orderIndex: 1, type: "MCQ" as const },
      { id: "r3", sectionId: "sec_reading", orderIndex: 2, type: "MCQ" as const },
      {
        id: "f1",
        sectionId: "sec_free",
        orderIndex: 3,
        type: "MCQ" as const,
        options: [
          { key: "A", html: "Opt A", locked: false },
          { key: "B", html: "Opt B", locked: false },
          { key: "C", html: "Opt C", locked: false },
          { key: "D", html: "Tất cả đều đúng", locked: true },
        ],
      },
      { id: "f2", sectionId: "sec_free", orderIndex: 4, type: "MCQ" as const },
      { id: "f3", sectionId: null, orderIndex: 5, type: "MCQ" as const },
    ];

    for (let i = 0; i < 15; i++) {
      const order = buildAttemptOrder(
        sections,
        questions,
        true,
        true,
        `student-seed-${i}`
      );
      const idxR1 = order.questionOrder.indexOf("r1");
      expect(idxR1).toBeGreaterThanOrEqual(0);
      expect(order.questionOrder[idxR1 + 1]).toBe("r2");
      expect(order.questionOrder[idxR1 + 2]).toBe("r3");

      // #D is locked at index 3
      expect(order.optionOrder["f1"][3]).toBe("D");
      expect(order.optionOrder["f1"].slice(0, 3).sort()).toEqual(["A", "B", "C"]);
      expect(order.examCode).toMatch(/^\d{3}$/);
    }
  });
});
