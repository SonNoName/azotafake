import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

(globalThis as unknown as { React: typeof React }).React = React;
vi.mock("katex/dist/katex.min.css", () => ({}));

import { renderLatexHtml } from "@/lib/latex";
import { AnswerResultDisplay } from "@/components/exam/AnswerResultDisplay";
import { AttemptResultView } from "@/components/exam/AttemptResultView";
import type { VisibleAttemptResult } from "@/lib/exam-visibility";

describe("renderLatexHtml", () => {
  it("renders inline $...$ and display $$...$$ LaTeX expressions with KaTeX", () => {
    expect(renderLatexHtml("")).toBe("");

    const inlineHtml = renderLatexHtml("<p>Tính $x^2 + 1$</p>");
    expect(inlineHtml).toContain('class="katex"');
    expect(inlineHtml).not.toContain('class="katex-display"');
    expect(inlineHtml).not.toContain("$x^2 + 1$");

    const displayHtml = renderLatexHtml("<p>$$\\frac{a}{b}$$</p>");
    expect(displayHtml).toContain("katex-display");
    expect(displayHtml).toContain('class="katex"');
  });

  it("preserves escaped dollar signs and already-rendered KaTeX markup", () => {
    const escaped = renderLatexHtml("<p>Giá \\$50 mỗi vé</p>");
    expect(escaped).toBe("<p>Giá \\$50 mỗi vé</p>");

    const alreadyRendered = '<p><span class="katex">x^2</span> and $y$</p>';
    expect(renderLatexHtml(alreadyRendered)).toBe(alreadyRendered);

    const singleQuoted = "<p><span class='katex'>x^2</span> and $y$</p>";
    expect(renderLatexHtml(singleQuoted)).toBe(singleQuoted);
  });

  it("does not throw on malformed LaTeX", () => {
    const broken = renderLatexHtml("<p>$\\invalidcommand{$</p>");
    expect(broken).toContain("katex");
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

  it("renders SHORT_ANSWER accepted variants as separate pills without raw JSON array strings", () => {
    const html = renderToStaticMarkup(
      React.createElement(AnswerResultDisplay, {
        type: "SHORT_ANSWER",
        studentAnswer: "$\\frac{5}{4}$",
        correctAnswer: ["-1,25", "-5/4"],
        showCorrectAnswer: true,
      })
    );

    expect(html).toContain("-1,25");
    expect(html).toContain("-5/4");
    expect(html).toContain("Đáp án chấp nhận:");
    expect(html).toContain('class="katex"');
    expect(html).not.toContain('["-1,25"');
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

  it("hides the leaderboard for guests when showLeaderboard is false or omitted", () => {
    const omitted = renderToStaticMarkup(
      React.createElement(AttemptResultView, {
        result: baseResult,
        examTitle: "Kiểm tra Toán 12",
        examSlug: "toan-12",
      })
    );
    expect(omitted).not.toContain("Đang tải bảng xếp hạng...");
    expect(omitted).not.toContain("Bảng xếp hạng");

    const explicitFalse = renderToStaticMarkup(
      React.createElement(AttemptResultView, {
        result: baseResult,
        examTitle: "Kiểm tra Toán 12",
        examSlug: "toan-12",
        showLeaderboard: false,
      })
    );
    expect(explicitFalse).not.toContain("Đang tải bảng xếp hạng...");
    expect(explicitFalse).not.toContain("Bảng xếp hạng");
  });

  it("renders the leaderboard when showLeaderboard is true and examSlug is provided", () => {
    const html = renderToStaticMarkup(
      React.createElement(AttemptResultView, {
        result: baseResult,
        examTitle: "Kiểm tra Toán 12",
        examSlug: "toan-12",
        showLeaderboard: true,
      })
    );
    expect(html).toContain("Đang tải bảng xếp hạng...");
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
  });
});
