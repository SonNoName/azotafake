import { describe, expect, it, vi } from "vitest";
import { parseExamFromPlainText, parsePdfExam } from "@/lib/parsers/pdf-exam";

vi.mock("pdf-parse", () => ({
  default: vi.fn(async (buf: Buffer) => ({
    text: buf.toString("utf8"),
  })),
}));

describe("PDF Exam Parser (2025 MoET Vietnamese format)", () => {
  const samplePdfText = [
    "Phần I. Đọc hiểu và Trắc nghiệm",
    "Đoạn văn: Giữ liền mạch đoạn đọc hiểu này khi trộn đề ($x \\in \\mathbb{R}$).",
    "Câu\u00A01: Giá trị của $\\int_0^1 2x\\,dx$ là:",
    "A. 0   *B. 1   C. 2   #D. Tất cả đều sai",
    "Lời giải: Nguyên hàm của $2x$ là $x^2$, nên giá trị bằng $1$.",
    "Trang\u00A01/2",
    "Câu 2. Đạo hàm của $\\ln x$ trên $(0; +\\infty)$ là:",
    "A. $x$\tB. $\\frac{1}{x}$\tC. $e^x$\tD. $1$",
    "",
    "Phần II. Trắc nghiệm Đúng/Sai",
    "Câu 3: Xét tính đúng sai của các mệnh đề sau:",
    "a) $2^3 = 8$\tb) $\\log_2 8 = 2$",
    "c) $\\sqrt{16} = 4$\td) $\\sin 0 = 1$",
    "",
    "Phần III. Trả lời ngắn",
    "Câu 4: Tìm nghiệm của phương trình $4x + 5 = 0$.",
    "Đáp án: -1,25 | -5/4",
    "Câu 5. Tính giá trị lớn nhất của hàm số $y = -x^2 + 25,5$.",
    "Page 2",
    "Phần IV. Tự luận",
    "Câu 6: Giải phương trình $$x^2 - 5x + 6 = 0$$.",
    "",
    "--- HẾT ---",
    "2-B",
    "3: a-Đ, b-S, c-Đ, d-S",
    "5: 25,5",
  ].join("\n");

  it("parses horizontal MCQ/TF, page footers, reading passage keepTogether, Lời giải, and HẾT keys from plain text", () => {
    const parsed = parseExamFromPlainText(samplePdfText);

    expect(parsed.sections).toHaveLength(4);
    expect(parsed.sections[0].keepTogether).toBe(true);
    expect(parsed.sections[0].passageHtml).toContain("Giữ liền mạch đoạn đọc hiểu");

    expect(parsed.questions).toHaveLength(6);

    // Q1: horizontal inline + *B + #D locked + Lời giải (Trang 1/2 stripped)
    const q1 = parsed.questions[0];
    expect(q1.type).toBe("MCQ");
    expect(q1.correctAnswer).toBe("B");
    expect(q1.explanationHtml).toContain("$1$");
    expect(q1.explanationHtml).not.toContain("Trang 1/2");
    const q1Opts = q1.options as Array<{ key: string; locked?: boolean }>;
    expect(q1Opts).toHaveLength(4);
    expect(q1Opts.find((o) => o.key === "D")?.locked).toBe(true);

    // Q2: tab-separated inline + HẾT table 2-B
    const q2 = parsed.questions[1];
    expect(q2.type).toBe("MCQ");
    expect(q2.correctAnswer).toBe("B");
    expect(q2.options).toHaveLength(4);

    // Q3: TRUE_FALSE with HẾT 3: a-Đ, b-S, c-Đ, d-S
    const q3 = parsed.questions[2];
    expect(q3.type).toBe("TRUE_FALSE");
    expect(q3.correctAnswer).toEqual({ a: true, b: false, c: true, d: false });

    // Q4 & Q5: SHORT_ANSWER (inline Đáp án & HẾT 5: 25,5)
    expect(parsed.questions[3].type).toBe("SHORT_ANSWER");
    expect(parsed.questions[3].correctAnswer).toEqual(["-1,25", "-5/4"]);
    expect(parsed.questions[4].type).toBe("SHORT_ANSWER");
    expect(parsed.questions[4].correctAnswer).toEqual(["25,5"]);

    // Q6: question without MCQ/TF options defaults to SHORT_ANSWER (Page 2 stripped)
    expect(parsed.questions[5].type).toBe("SHORT_ANSWER");
    expect(parsed.questions[5].promptHtml).toContain("$$x^2 - 5x + 6 = 0$$");
    expect(parsed.questions[5].promptHtml).not.toContain("Page 2");
  });

  it("parses PDF Buffer end-to-end via parsePdfExam", async () => {
    const parsed = await parsePdfExam(Buffer.from(samplePdfText, "utf8"));
    expect(parsed.questions).toHaveLength(6);
    expect(parsed.warnings).toHaveLength(0);
    expect(parsed.questions.map((q) => q.type)).toEqual([
      "MCQ",
      "MCQ",
      "TRUE_FALSE",
      "SHORT_ANSWER",
      "SHORT_ANSWER",
      "SHORT_ANSWER",
    ]);
  });
});
