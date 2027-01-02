import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

(globalThis as unknown as { React: typeof React }).React = React;
vi.mock("katex/dist/katex.min.css", () => ({}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({
    refresh: vi.fn(),
    push: vi.fn(),
    replace: vi.fn(),
    back: vi.fn(),
  }),
}));

import {
  formatShortAnswerToLatex,
  renderLatexHtml,
  renderShortAnswerLatexHtml,
} from "@/lib/latex";
import { AnswerResultDisplay } from "@/components/exam/AnswerResultDisplay";
import {
  AttemptResultView,
  checkPracticeAnswer,
  partitionResultQuestions,
} from "@/components/exam/AttemptResultView";
import ExamAnalytics, {
  computeQuestionBreakdown,
  type ExamAnalyticsData,
} from "@/components/exam/ExamAnalytics";
import type { VisibleAttemptResult } from "@/lib/exam-visibility";

describe("renderLatexHtml", () => {
  it("renders inline $...$ / \\(...\\) and display $$...$$ / \\[...\\] LaTeX expressions with KaTeX", () => {
    expect(renderLatexHtml("")).toBe("");

    const inlineHtml = renderLatexHtml("<p>Tính $x^2 + 1$</p>");
    expect(inlineHtml).toContain('class="katex"');
    expect(inlineHtml).not.toContain('class="katex-display"');
    expect(inlineHtml).not.toContain("$x^2 + 1$");

    const parenInlineHtml = renderLatexHtml("<p>Tính \\(x^2 + 1\\)</p>");
    expect(parenInlineHtml).toContain('class="katex"');
    expect(parenInlineHtml).not.toContain('class="katex-display"');
    expect(parenInlineHtml).not.toContain("\\(x^2 + 1\\)");

    const displayHtml = renderLatexHtml("<p>$$\\frac{a}{b}$$</p>");
    expect(displayHtml).toContain("katex-display");
    expect(displayHtml).toContain('class="katex"');

    const bracketDisplayHtml = renderLatexHtml("<p>\\[\\frac{a}{b}\\]</p>");
    expect(bracketDisplayHtml).toContain("katex-display");
    expect(bracketDisplayHtml).toContain('class="katex"');
  });

  it("preserves escaped dollar signs, escaped delimiters, and already-rendered KaTeX markup", () => {
    const escaped = renderLatexHtml("<p>Giá \\$50 mỗi vé</p>");
    expect(escaped).toBe("<p>Giá \\$50 mỗi vé</p>");

    const escapedParen = renderLatexHtml("<p>Ký hiệu \\\\(x\\\\) và \\\\[y\\\\]</p>");
    expect(escapedParen).toBe("<p>Ký hiệu \\\\(x\\\\) và \\\\[y\\\\]</p>");

    const alreadyRendered = '<p><span class="katex">x^2</span> and $y$</p>';
    expect(renderLatexHtml(alreadyRendered)).toBe(alreadyRendered);

    const singleQuoted = "<p><span class='katex'>x^2</span> and $y$</p>";
    expect(renderLatexHtml(singleQuoted)).toBe(singleQuoted);
  });

  it("does not throw on malformed LaTeX or Vietnamese characters in math mode", () => {
    const broken = renderLatexHtml("<p>$\\invalidcommand{$</p>");
    expect(broken).toContain("katex");

    const viMath = renderLatexHtml("<p>$x \\text{ hoặc } y$</p>");
    expect(viMath).toContain('class="katex"');
  });
});

describe("formatShortAnswerToLatex & renderShortAnswerLatexHtml", () => {
  it("converts fractions, roots, exponents, constants, and raw LaTeX cleanly", () => {
    expect(formatShortAnswerToLatex("5/4")).toBe("\\frac{5}{4}");
    expect(formatShortAnswerToLatex("-5/4")).toBe("-\\frac{5}{4}");
    expect(formatShortAnswerToLatex("sqrt(2)/2")).toBe("\\frac{\\sqrt{2}}{2}");
    expect(formatShortAnswerToLatex("2sqrt(3)/5")).toBe("\\frac{2\\sqrt{3}}{5}");
    expect(formatShortAnswerToLatex("(x+1)/(x-1)")).toBe("\\frac{x+1}{x-1}");
    expect(formatShortAnswerToLatex("2^3")).toBe("2^3");
    expect(formatShortAnswerToLatex("x^(n+1)")).toBe("x^{n+1}");
    expect(formatShortAnswerToLatex("\\frac{5}{4}")).toBe("\\frac{5}{4}");
    expect(formatShortAnswerToLatex("pi")).toBe("\\pi");
    expect(formatShortAnswerToLatex("3π/2")).toBe("\\frac{3\\pi}{2}");
    expect(formatShortAnswerToLatex("√2")).toBe("\\sqrt{2}");
    expect(formatShortAnswerToLatex("sin⁻¹(1)")).toBe("\\sin^{-1}(1)");
    expect(formatShortAnswerToLatex("±∞")).toBe("\\pm \\infty");
    expect(formatShortAnswerToLatex("a ≤ b ≠ c ≥ d")).toBe("a \\le b \\ne c \\ge d");

    const renderedFrac = renderShortAnswerLatexHtml("-5/4");
    expect(renderedFrac).toContain('class="katex"');
    expect(renderedFrac).toContain("-\\frac{5}{4}");

    const renderedParen = renderShortAnswerLatexHtml("\\(5/4\\)");
    expect(renderedParen).toContain('class="katex"');
    expect(renderedParen).toContain("5/4");
  });

  it("escapes XSS and non-math prose instead of rendering raw HTML", () => {
    expect(formatShortAnswerToLatex("<script>alert(1)</script>")).toBeNull();
    const xss = renderShortAnswerLatexHtml("<script>alert(1)</script>");
    expect(xss).toBe("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(xss).not.toContain("<script>");

    const xssDelimited = renderShortAnswerLatexHtml("Giá trị <img src=x onerror=alert(1)> và \\(x^2\\)");
    expect(xssDelimited).toContain("&lt;img src=x onerror=alert(1)&gt;");
    expect(xssDelimited).toContain('class="katex"');
    expect(xssDelimited).not.toContain("<img");

    expect(formatShortAnswerToLatex("Không xác định")).toBeNull();
    expect(renderShortAnswerLatexHtml("Không xác định")).toBe("Không xác định");
  });
});

describe("AnswerResultDisplay (MCQ, TRUE_FALSE, SHORT_ANSWER, ESSAY)", () => {
  it("renders MCQ option letter and KaTeX option HTML without raw JSON", () => {
    const html = renderToStaticMarkup(
      React.createElement(AnswerResultDisplay, {
        type: "MCQ",
        options: [
          { key: "A", html: "$x = 1$" },
          { key: "B", html: "$x = 2$" },
        ],
        studentAnswer: "A",
        correctAnswer: "B",
        showCorrectAnswer: true,
      })
    );

    expect(html).toContain("Bài làm:");
    expect(html).toContain("Đáp án đúng:");
    expect(html).toContain('class="katex"');
    expect(html).not.toContain('{"key"');
  });

  it("renders TRUE_FALSE in Đúng/Sai boxes highlighted green/red without any Đáp án label", () => {
    const html = renderToStaticMarkup(
      React.createElement(AnswerResultDisplay, {
        type: "TRUE_FALSE",
        options: [
          { key: "a", html: "$2$ là số chẵn", isTrue: true },
          { key: "b", html: "$3$ là số chẵn", isTrue: false },
          { key: "c", html: "$5 > 1$", isTrue: true },
        ],
        studentAnswer: { a: true, b: true },
        correctAnswer: { a: true, b: false, c: true },
        showCorrectAnswer: true,
      })
    );

    expect(html).toContain("a)");
    expect(html).toContain("b)");
    expect(html).toContain("c)");
    expect(html).toContain("Đúng");
    expect(html).toContain("Sai");
    expect(html).not.toContain("Đáp án");
    expect(html).not.toContain("Chưa chọn");
    expect(html).toContain('class="katex"');
    expect(html).not.toContain('{"a":true');
    // Unanswered/wrong rows show highlighted emerald-50 box on the true/false cell itself
    expect(html).toContain("bg-emerald-50");
    expect(html).toContain("bg-rose-100");
  });

  it("hides correct answer block on MCQ and SHORT_ANSWER when student answered correctly", () => {
    const mcqRight = renderToStaticMarkup(
      React.createElement(AnswerResultDisplay, {
        type: "MCQ",
        options: [
          { key: "A", html: "$x = 1$" },
          { key: "B", html: "$x = 2$" },
        ],
        studentAnswer: "B",
        correctAnswer: "B",
        showCorrectAnswer: true,
      })
    );
    expect(mcqRight).toContain("Bài làm:");
    expect(mcqRight).not.toContain("Đáp án đúng:");

    const saRight = renderToStaticMarkup(
      React.createElement(AnswerResultDisplay, {
        type: "SHORT_ANSWER",
        studentAnswer: "1.25",
        correctAnswer: ["1.25", "5/4"],
        showCorrectAnswer: true,
      })
    );
    expect(saRight).toContain("Bài làm:");
    expect(saRight).not.toContain("Đáp án chấp nhận:");
  });

  it("renders SHORT_ANSWER accepted variants as LaTeX pills without raw JSON array strings", () => {
    const html = renderToStaticMarkup(
      React.createElement(AnswerResultDisplay, {
        type: "SHORT_ANSWER",
        studentAnswer: "5/4",
        correctAnswer: ["-1,25", "-5/4"],
        showCorrectAnswer: true,
      })
    );

    expect(html).toContain("-1,25");
    expect(html).toContain("\\frac{5}{4}");
    expect(html).toContain("-\\frac{5}{4}");
    expect(html).toContain("Đáp án chấp nhận:");
    expect(html).toContain('class="katex"');
    expect(html).not.toContain('["-1,25"');
  });

  it("renders live LaTeX preview inside MathSymbolPad and handles partial typing gracefully", async () => {
    const { default: MathSymbolPad } = await import(
      "@/components/exam/MathSymbolPad"
    );
    const html = renderToStaticMarkup(
      React.createElement(MathSymbolPad, {
        value: "5/4",
        onChange: () => {},
      })
    );
    expect(html).toContain("Hiển thị:");
    expect(html).toContain('class="katex"');
    expect(html).toContain("\\frac{5}{4}");

    // Partial / incomplete expressions must not render broken katex-error preview
    for (const partial of ["5/", "sqrt(", "\\frac{1}{", "2^"]) {
      const partialHtml = renderToStaticMarkup(
        React.createElement(MathSymbolPad, {
          value: partial,
          onChange: () => {},
        })
      );
      expect(partialHtml).not.toContain("Hiển thị:");
      expect(partialHtml).not.toContain("katex-error");
    }
  });

  it("escapes plain HTML in SHORT_ANSWER text and splits pipe-delimited variants", () => {
    const html = renderToStaticMarkup(
      React.createElement(AnswerResultDisplay, {
        type: "SHORT_ANSWER",
        studentAnswer: "a < b & c > d",
        correctAnswer: "10 | 10,0",
        showCorrectAnswer: true,
      })
    );

    expect(html).toContain("a &lt; b &amp; c &gt; d");
    expect(html).toContain("10,0");
  });

  it("renders ESSAY text with KaTeX and attached file links cleanly", () => {
    const html = renderToStaticMarkup(
      React.createElement(AnswerResultDisplay, {
        type: "ESSAY",
        studentAnswer: {
          text: "Ta có $a^2 + b^2 = c^2$.",
          files: [{ fileName: "loi-giai.pdf", url: "/api/files/loi-giai.pdf" }],
        },
        showCorrectAnswer: false,
      })
    );

    expect(html).toContain("Bài làm tự luận:");
    expect(html).toContain('class="katex"');
    expect(html).toContain("loi-giai.pdf");
    expect(html).toContain('href="/api/files/loi-giai.pdf"');
    expect(html).not.toContain('"fileName"');
  });
});

describe("AttemptResultView", () => {
  const baseResult: VisibleAttemptResult = {
    attemptId: "att-1",
    examCode: "205",
    attemptNumber: 2,
    status: "GRADED",
    submittedAt: "2026-12-17T08:30:00.000Z",
    canViewScore: true,
    canViewAnswers: true,
    scoreHiddenReason: null,
    answerHiddenReason: null,
    autoScore: 8,
    manualScore: 0,
    totalScore: 8,
    maxPoints: 10,
    violationCount: 1,
    hiddenWrongCount: 1,
    questions: [
      {
        id: "q1",
        sectionId: null,
        orderIndex: 1,
        type: "MCQ",
        promptHtml: "<p>Tính $\\sqrt{9}$</p>",
        points: 5,
        options: [
          { key: "A", html: "$2$" },
          { key: "B", html: "$3$" },
        ],
        studentAnswer: "B",
        isCorrect: true,
        pointsEarned: 5,
        teacherFeedback: "Chính xác",
        correctAnswer: "B",
        explanationHtml: "<p>Vì $3^2 = 9$</p>",
      },
    ],
  };

  it("renders score summary, KaTeX prompts/explanations, hiddenWrongCount banner, and feedback", () => {
    const html = renderToStaticMarkup(
      React.createElement(AttemptResultView, {
        result: baseResult,
        examTitle: "Kiểm tra Toán 12",
        onRetry: () => {},
        retryLabel: "Làm lại ngay",
      })
    );

    expect(html).toContain("Kiểm tra Toán 12");
    expect(html).toContain("205");
    expect(html).toContain("8 / 10");
    expect(html).toContain("Đã ẩn 1 câu trả lời sai");
    expect(html).toContain("Chính xác");
    expect(html).toContain("Lời giải:");
    expect(html).toContain("Làm lại ngay");
    expect(html).toContain('class="katex"');
  });

  it("respects scoreHiddenReason and answerHiddenReason when visibility is restricted", () => {
    const restricted: VisibleAttemptResult = {
      ...baseResult,
      canViewScore: false,
      canViewAnswers: false,
      scoreHiddenReason: "Điểm sẽ công bố sau khi đóng đề.",
      answerHiddenReason: "Đáp án đang được ẩn.",
      autoScore: null,
      manualScore: null,
      totalScore: null,
      hiddenWrongCount: 0,
      questions: [],
    };

    const html = renderToStaticMarkup(
      React.createElement(AttemptResultView, {
        result: restricted,
        examTitle: "Đề kiểm tra",
      })
    );

    expect(html).toContain("Điểm sẽ công bố sau khi đóng đề.");
    expect(html).toContain("Đáp án đang được ẩn.");
    expect(html).not.toContain("8 / 10");
    expect(html).not.toContain("Lời giải:");
    expect(html).not.toContain("Câu sai");
    expect(html).not.toContain("Câu đúng");
  });

  it("renders filter pills with counts and partitions questions accurately", () => {
    const multiResult: VisibleAttemptResult = {
      ...baseResult,
      hiddenWrongCount: 0,
      questions: [
        baseResult.questions[0],
        {
          id: "q2",
          sectionId: null,
          orderIndex: 2,
          type: "MCQ",
          promptHtml: "Câu 2 sai",
          points: 2,
          options: [{ key: "A", html: "1" }, { key: "B", html: "2" }],
          explanationHtml: null,
          studentAnswer: "B",
          correctAnswer: "A",
          isCorrect: false,
          pointsEarned: 0,
          teacherFeedback: null,
        },
        {
          id: "q3",
          sectionId: null,
          orderIndex: 3,
          type: "SHORT_ANSWER",
          promptHtml: "Câu 3 bỏ trống",
          points: 2,
          options: null,
          explanationHtml: null,
          studentAnswer: null,
          correctAnswer: "42",
          isCorrect: null,
          pointsEarned: 0,
          teacherFeedback: null,
        },
      ],
    };

    const html = renderToStaticMarkup(
      React.createElement(AttemptResultView, {
        result: multiResult,
        examTitle: "Đề luyện tập",
      })
    );

    expect(html).toContain("Tất cả");
    expect(html).toContain("Câu sai");
    expect(html).toContain("Câu đúng");
    expect(html).toContain(">3<");
    expect(html).toContain(">2<");
    expect(html).toContain(">1<");

    const partitioned = partitionResultQuestions(multiResult.questions, true);
    expect(partitioned.all.map((item) => item.index)).toEqual([0, 1, 2]);
    expect(partitioned.correct.map((item) => item.question.id)).toEqual(["q1"]);
    expect(partitioned.wrong.map((item) => item.question.id)).toEqual([
      "q2",
      "q3",
    ]);
    expect(partitioned.wrong.map((item) => item.index)).toEqual([1, 2]);
  });

  it("displays shuffled MCQ student choice letter via optionOrder (#17) and preserves displayIndex when wrong answers are hidden (#32)", () => {
    const shuffledHtml = renderToStaticMarkup(
      React.createElement(AnswerResultDisplay, {
        type: "MCQ",
        options: [
          { key: "A", html: "Nội dung gốc A" },
          { key: "B", html: "Nội dung gốc B" },
          { key: "C", html: "Nội dung gốc C" },
          { key: "D", html: "Nội dung gốc D" },
        ],
        optionOrder: ["D", "C", "B", "A"],
        studentAnswer: "D",
        correctAnswer: "A",
        showCorrectAnswer: true,
      })
    );

    // Student selected option positioned first (label A, original key D); correct option A is positioned 4th (label D)
    expect(shuffledHtml).toContain(">A<");
    expect(shuffledHtml).toContain("Nội dung gốc D");
    expect(shuffledHtml).toContain(">D<");
    expect(shuffledHtml).toContain("Nội dung gốc A");

    const filteredResult = {
      ...baseResult,
      hiddenWrongCount: 9,
      questions: [
        {
          ...baseResult.questions[0],
          id: "q6",
          orderIndex: 5,
          displayIndex: 6,
          promptHtml: "<p>Đây là nội dung câu 6</p>",
        },
      ],
    } as VisibleAttemptResult;

    const resultHtml = renderToStaticMarkup(
      React.createElement(AttemptResultView, {
        result: filteredResult,
        examTitle: "Đề 10 câu",
      })
    );

    expect(resultHtml).toContain("Câu 6");
    expect(resultHtml).not.toContain("Câu 1<");
  });

  it("renders 'Luyện lại câu sai' button only when answers are shown and >= 1 missed question exists, and checks practice answers matching grading rules", () => {
    const multiResult: VisibleAttemptResult = {
      ...baseResult,
      hiddenWrongCount: 0,
      questions: [
        baseResult.questions[0],
        {
          id: "q2",
          sectionId: null,
          orderIndex: 2,
          type: "MCQ",
          promptHtml: "Câu 2 sai",
          points: 2,
          options: [
            { key: "A", html: "1" },
            { key: "B", html: "2" },
          ],
          explanationHtml: null,
          studentAnswer: "B",
          correctAnswer: "A",
          isCorrect: false,
          pointsEarned: 0,
          teacherFeedback: null,
        },
        {
          id: "q3",
          sectionId: null,
          orderIndex: 3,
          type: "TRUE_FALSE",
          promptHtml: "Câu 3 Đúng/Sai",
          points: 1,
          options: [
            { key: "a", html: "Ý a", isTrue: true },
            { key: "b", html: "Ý b", isTrue: false },
          ],
          explanationHtml: null,
          studentAnswer: { a: false, b: false },
          correctAnswer: { a: true, b: false },
          isCorrect: false,
          pointsEarned: 0.5,
          teacherFeedback: null,
        },
      ],
    };

    const withButtonHtml = renderToStaticMarkup(
      React.createElement(AttemptResultView, {
        result: multiResult,
        examTitle: "Đề luyện tập",
      })
    );
    expect(withButtonHtml).toContain("Luyện lại câu sai (2 câu)");

    const allCorrectHtml = renderToStaticMarkup(
      React.createElement(AttemptResultView, {
        result: { ...baseResult, hiddenWrongCount: 0 },
        examTitle: "Đề toàn đúng",
      })
    );
    expect(allCorrectHtml).not.toContain("Luyện lại câu sai");

    // MCQ practice check
    expect(
      checkPracticeAnswer({ type: "MCQ", correctAnswer: "A" }, "a").isCorrect
    ).toBe(true);
    expect(
      checkPracticeAnswer({ type: "MCQ", correctAnswer: "A" }, "B").isCorrect
    ).toBe(false);

    // TRUE_FALSE practice check
    const tfResPartial = checkPracticeAnswer(
      {
        type: "TRUE_FALSE",
        options: [
          { key: "a", html: "a", isTrue: true },
          { key: "b", html: "b", isTrue: false },
        ],
        correctAnswer: { a: true, b: false },
      },
      { a: true, b: true }
    );
    expect(tfResPartial.isCorrect).toBe(false);
    expect(tfResPartial.hint).toContain("1/2");
    expect(
      checkPracticeAnswer(
        {
          type: "TRUE_FALSE",
          correctAnswer: { a: true, b: false },
        },
        { a: true, b: false }
      ).isCorrect
    ).toBe(true);

    // SHORT_ANSWER practice check (matches src/lib/grading.ts: dot decimals, pipe/array variants, comma warning)
    expect(
      checkPracticeAnswer(
        { type: "SHORT_ANSWER", correctAnswer: ["-1.25", "-5/4"] },
        " −5/4 "
      ).isCorrect
    ).toBe(true);
    expect(
      checkPracticeAnswer(
        { type: "SHORT_ANSWER", correctAnswer: "-1.25 | -5/4" },
        "-1.250"
      ).isCorrect
    ).toBe(true);
    const commaAttempt = checkPracticeAnswer(
      { type: "SHORT_ANSWER", correctAnswer: ["1.5"] },
      "1,5"
    );
    expect(commaAttempt.isCorrect).toBe(false);
    expect(commaAttempt.hint).toContain("dấu chấm (.)");
  });
});

describe("ExamAnalytics per-question breakdown (#339)", () => {
  it("computes MCQ option distribution, TRUE_FALSE per-statement accuracy, and handles 0 submitted attempts", () => {
    const questions = [
      {
        id: "q1",
        orderIndex: 0,
        type: "MCQ",
        promptHtml: "Câu 1",
        points: 1,
        options: [
          { key: "A", html: "A" },
          { key: "B", html: "B" },
          { key: "C", html: "C" },
          { key: "D", html: "D" },
        ],
        correctAnswer: "B",
      },
      {
        id: "q2",
        orderIndex: 1,
        type: "TRUE_FALSE",
        promptHtml: "Câu 2",
        points: 1,
        options: [
          { key: "a", html: "a", isTrue: true },
          { key: "b", html: "b", isTrue: false },
        ],
        correctAnswer: { a: true, b: false },
      },
    ];

    const emptyBreakdown = computeQuestionBreakdown(questions, [
      {
        id: "in-prog",
        examCode: "101",
        attemptNumber: 1,
        status: "IN_PROGRESS",
        startedAt: "2026-12-30T00:00:00.000Z",
        submittedAt: null,
        autoScore: null,
        manualScore: null,
        totalScore: null,
        violationCount: 0,
        studentName: "HS Đang Làm",
        studentEmail: null,
        className: null,
        answers: [],
        logs: [],
      },
    ]);
    expect(emptyBreakdown[0].correctRate).toBe(0);
    expect(emptyBreakdown[0].mcqOptions?.every((o) => o.percent === 0)).toBe(true);
    expect(emptyBreakdown[1].trueFalseStatements?.every((s) => s.accuracyRate === 0)).toBe(true);

    const attempts = [
      {
        id: "a1",
        examCode: "101",
        attemptNumber: 1,
        status: "GRADED",
        startedAt: "2026-12-30T00:00:00.000Z",
        submittedAt: "2026-12-30T00:10:00.000Z",
        autoScore: 2,
        manualScore: 0,
        totalScore: 2,
        violationCount: 0,
        studentName: "HS 1",
        studentEmail: null,
        className: "11A1",
        answers: [
          { id: "an1", questionId: "q1", answerData: "B", isCorrect: true, pointsEarned: 1, teacherFeedback: null },
          { id: "an2", questionId: "q2", answerData: { a: true, b: false }, isCorrect: true, pointsEarned: 1, teacherFeedback: null },
        ],
        logs: [],
      },
      {
        id: "a2",
        examCode: "101",
        attemptNumber: 1,
        status: "GRADED",
        startedAt: "2026-12-30T00:00:00.000Z",
        submittedAt: "2026-12-30T00:12:00.000Z",
        autoScore: 0.5,
        manualScore: 0,
        totalScore: 0.5,
        violationCount: 0,
        studentName: "HS 2",
        studentEmail: null,
        className: "11A1",
        answers: [
          { id: "an3", questionId: "q1", answerData: "C", isCorrect: false, pointsEarned: 0, teacherFeedback: null },
          { id: "an4", questionId: "q2", answerData: { a: true, b: true }, isCorrect: false, pointsEarned: 0.5, teacherFeedback: null },
        ],
        logs: [],
      },
    ];

    const breakdown = computeQuestionBreakdown(questions, attempts);
    expect(breakdown[0].correctRate).toBe(50);
    expect(breakdown[0].wrongRate).toBe(50);
    expect(breakdown[0].mcqOptions).toEqual([
      { key: "A", count: 0, percent: 0, isCorrect: false },
      { key: "B", count: 1, percent: 50, isCorrect: true },
      { key: "C", count: 1, percent: 50, isCorrect: false },
      { key: "D", count: 0, percent: 0, isCorrect: false },
    ]);
    expect(breakdown[1].trueFalseStatements).toEqual([
      { key: "a", correctCount: 2, totalAnswered: 2, accuracyRate: 100 },
      { key: "b", correctCount: 1, totalAnswered: 2, accuracyRate: 50 },
    ]);

    const initialData: ExamAnalyticsData = {
      exam: {
        id: "ex1",
        slug: "toan-11",
        title: "Kiểm tra Toán",
        mode: "PARSED",
        totalPoints: 2,
        targetScale: null,
        enableSupervision: true,
        requireWebcam: false,
        questions,
      },
      analytics: {
        totalAttempts: 2,
        completedAttempts: 2,
        inProgressAttempts: 0,
        scaleMax: 10,
        minScore: 0.5,
        maxScore: 2,
        avgScore: 1.25,
        medianScore: 1.25,
        histogram: [],
        questionStats: [],
      },
      attempts,
    };

    const html = renderToStaticMarkup(
      React.createElement(ExamAnalytics, { initialData })
    );
    expect(html).toContain("Phân tích từng câu hỏi (2 câu)");
    expect(html).toContain("Theo thứ tự câu");
    expect(html).toContain("Sai nhiều nhất");
    expect(html).toContain("B:");
    expect(html).toContain("50%");
    expect(html).toContain("a)");
    expect(html).toContain("100%");
    expect(html).toContain("Chấm lại đề");
    expect(html).toContain("Mở lại +15p");
    expect(html).toContain("Xóa lượt");
  });

  it("renders regrade button and per-attempt rescue controls (+15 phút, Mở lại +15p, Xóa lượt)", () => {
    const initialData: ExamAnalyticsData = {
      exam: {
        id: "exam-rescue",
        slug: "exam-rescue",
        title: "Đề kiểm tra cứu trợ",
        mode: "EXAM",
        totalPoints: 10,
        targetScale: 10,
        enableSupervision: true,
        requireWebcam: false,
        questions: [
          {
            id: "q1",
            orderIndex: 0,
            type: "MULTIPLE_CHOICE",
            promptHtml: "<p>Câu 1</p>",
            points: 10,
            options: [
              { id: "a", text: "1" },
              { id: "b", text: "2" },
            ],
            correctAnswer: "a",
          },
        ],
      },
      analytics: {
        totalAttempts: 2,
        completedAttempts: 1,
        inProgressAttempts: 1,
        scaleMax: 10,
        minScore: 10,
        maxScore: 10,
        avgScore: 10,
        medianScore: 10,
        histogram: [
          {
            index: 0,
            label: "8-10",
            min: 8,
            max: 10,
            count: 1,
            percentage: 100,
          },
        ],
        questionStats: [],
      },
      attempts: [
        {
          id: "att-live",
          examCode: "001",
          attemptNumber: 1,
          status: "IN_PROGRESS",
          startedAt: "2026-01-01T08:00:00.000Z",
          submittedAt: null,
          autoScore: null,
          manualScore: null,
          totalScore: null,
          violationCount: 0,
          studentName: "Nguyễn Văn A",
          studentEmail: null,
          className: "12A1",
          answers: [],
          logs: [],
        },
        {
          id: "att-done",
          examCode: "002",
          attemptNumber: 1,
          status: "GRADED",
          startedAt: "2026-01-01T08:00:00.000Z",
          submittedAt: "2026-01-01T08:30:00.000Z",
          autoScore: 10,
          manualScore: null,
          totalScore: 10,
          violationCount: 0,
          studentName: "Trần Thị B",
          studentEmail: null,
          className: "12A1",
          answers: [
            {
              id: "ans-1",
              questionId: "q1",
              answerData: "a",
              isCorrect: true,
              pointsEarned: 10,
              teacherFeedback: null,
            },
          ],
          logs: [],
        },
      ],
    };

    const html = renderToStaticMarkup(
      React.createElement(ExamAnalytics, { initialData })
    );
    expect(html).toContain("Chấm lại đề");
    expect(html).toContain("+15 phút");
    expect(html).toContain("Mở lại +15p");
    expect(html).toContain("Xóa lượt");
  });
});
