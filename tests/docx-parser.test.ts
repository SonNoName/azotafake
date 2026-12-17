import { describe, expect, it, vi } from "vitest";
import JSZip from "jszip";
import { parseDocxExam } from "@/lib/parsers/docx-exam";
import { parseExamFromPlainText } from "@/lib/parsers/pdf-exam";

async function buildMockDocx(opts: {
  documentXml: string;
  relsXml?: string;
  media?: Record<string, Buffer>;
}): Promise<Buffer> {
  const zip = new JSZip();
  zip.file("word/document.xml", opts.documentXml);
  if (opts.relsXml) {
    zip.file("word/_rels/document.xml.rels", opts.relsXml);
  }
  if (opts.media) {
    for (const [name, buf] of Object.entries(opts.media)) {
      zip.file(`word/media/${name}`, buf);
    }
  }
  return zip.generateAsync({ type: "nodebuffer" });
}

describe("parseDocxExam", () => {
  it("parses sections, red/bold/underline keys, *# locked options, True/False a)-d), <br>, $math$, images, Lời giải, and HẾT table", async () => {
    const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
            xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
            xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <w:body>
    <w:p><w:r><w:t>Nhóm 1. Đọc đoạn văn sau và trả lời câu 1 - 2:</w:t></w:r></w:p>
    <w:p><w:r><w:t>Cho hàm số $f(x) = x^2 + 2x$ có đồ thị như hình vẽ:</w:t></w:r>
         <w:r><w:drawing><a:blip r:embed="rIdImg1"/></w:drawing></w:r></w:p>

    <w:p><w:r><w:t>Câu 1. Giá trị của $f(1)$ bằng bao nhiêu?[&lt;br&gt;]Chọn đáp án đúng:</w:t></w:r></w:p>
    <w:p><w:r><w:rPr><w:b/></w:rPr><w:t>A. </w:t></w:r><w:r><w:t>1</w:t></w:r></w:p>
    <w:p><w:r><w:rPr><w:b/></w:rPr><w:t>B. </w:t></w:r><w:r><w:t>2</w:t></w:r></w:p>
    <w:p><w:r><w:rPr><w:b/><w:color w:val="FF0000"/></w:rPr><w:t>C. 3</w:t></w:r></w:p>
    <w:p><w:r><w:rPr><w:b/></w:rPr><w:t>#D. </w:t></w:r><w:r><w:t>Tất cả đều sai</w:t></w:r></w:p>
    <w:p><w:r><w:t>Lời giải: Thay $x=1$ ta được $f(1) = 1 + 2 = 3$.</w:t></w:r></w:p>

    <w:p><w:r><w:t>Câu 2. Đạo hàm $f'(x)$ là:</w:t></w:r></w:p>
    <w:p><w:r><w:t>A. $x$    B. $2x+2$    C. $2x$    *#D. Kết quả khác</w:t></w:r></w:p>

    <w:p><w:r><w:t>Phần II. Câu trắc nghiệm đúng sai</w:t></w:r></w:p>
    <w:p><w:r><w:t>Câu 3. Xét tính đúng sai của các mệnh đề sau:</w:t></w:r></w:p>
    <w:p><w:r><w:t>*a) $f(0) = 0$</w:t></w:r></w:p>
    <w:p><w:r><w:t>b) $f(-1) = 2$</w:t></w:r></w:p>
    <w:p><w:r><w:rPr><w:u w:val="single"/></w:rPr><w:t>c) Hàm số có cực tiểu tại $x = -1$</w:t></w:r></w:p>
    <w:p><w:r><w:t>d) Đồ thị không cắt trục hoành</w:t></w:r></w:p>

    <w:p><w:r><w:t>Câu 4. Một câu lấy đáp án từ bảng sau chữ HẾT:</w:t></w:r></w:p>
    <w:p><w:r><w:t>A. Phương án 1</w:t></w:r></w:p>
    <w:p><w:r><w:t>B. Phương án 2</w:t></w:r></w:p>
    <w:p><w:r><w:t>C. Phương án 3</w:t></w:r></w:p>
    <w:p><w:r><w:t>D. Phương án 4</w:t></w:r></w:p>

    <w:p><w:r><w:t>--- HẾT ---</w:t></w:r></w:p>
    <w:p><w:r><w:t>4-B</w:t></w:r></w:p>
  </w:body>
</w:document>`;

    const relsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rIdImg1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/graph1.png"/>
</Relationships>`;

    const fakePng = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
    const uploadImage = vi.fn().mockResolvedValue("/api/files/exams/graph1.png");

    const buf = await buildMockDocx({
      documentXml,
      relsXml,
      media: { "graph1.png": fakePng },
    });

    const parsed = await parseDocxExam(buf, uploadImage);

    expect(uploadImage).toHaveBeenCalledTimes(1);
    expect(parsed.sections).toHaveLength(2);
    expect(parsed.sections[0].keepTogether).toBe(true);
    expect(parsed.sections[0].passageHtml).toContain("$f(x) = x^2 + 2x$");
    expect(parsed.sections[0].passageHtml).toContain("/api/files/exams/graph1.png");

    expect(parsed.questions).toHaveLength(4);

    // Q1: Red C wins even though A, B, C, D all have bold labels; #D is locked; <br> converted; Lời giải extracted
    const q1 = parsed.questions[0];
    expect(q1.type).toBe("MCQ");
    expect(q1.correctAnswer).toBe("C");
    expect(q1.promptHtml).toContain("$f(1)$");
    expect(q1.promptHtml).toContain("<br/>");
    expect(q1.explanationHtml).toContain("$f(1) = 1 + 2 = 3$");
    const q1Opts = q1.options as Array<{ key: string; locked?: boolean }>;
    expect(q1Opts.find((o) => o.key === "D")?.locked).toBe(true);

    // Q2: Inline options on a single paragraph + *#D. prefix
    const q2 = parsed.questions[1];
    expect(q2.type).toBe("MCQ");
    expect(q2.options).toHaveLength(4);
    expect(q2.correctAnswer).toBe("D");
    const q2Opts = q2.options as Array<{ key: string; locked?: boolean }>;
    expect(q2Opts.find((o) => o.key === "D")?.locked).toBe(true);

    // Q3: TRUE_FALSE with *a) and underlined c) -> a=true, b=false, c=true, d=false
    const q3 = parsed.questions[2];
    expect(q3.type).toBe("TRUE_FALSE");
    expect(q3.correctAnswer).toEqual({
      a: true,
      b: false,
      c: true,
      d: false,
    });

    // Q4: Answer key resolved from HẾT table (4-B)
    const q4 = parsed.questions[3];
    expect(q4.type).toBe("MCQ");
    expect(q4.correctAnswer).toBe("B");
  });

  it("recognizes colon prefixes (Câu 1:, Bài 2:), horizontal MCQ/TF lines, <w:br/> breaks, and HẾT table MCQ/ĐS/ShortAnswer", async () => {
    const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p><w:r><w:rPr><w:b/></w:rPr><w:t>Phần I. Trắc nghiệm</w:t></w:r></w:p>
    <w:p><w:r><w:rPr><w:b/></w:rPr><w:t>Câu 1: </w:t></w:r><w:r><w:t>Nghiệm của $2x - 6 = 0$ là:</w:t></w:r></w:p>
    <w:p><w:r><w:t>A. 1</w:t></w:r><w:r><w:tab/></w:r><w:r><w:t>B. 2</w:t></w:r><w:r><w:tab/></w:r><w:r><w:rPr><w:u w:val="single"/></w:rPr><w:t>C. 3</w:t></w:r><w:r><w:tab/></w:r><w:r><w:t>#D. 4</w:t></w:r></w:p>

    <w:p><w:r><w:t>Bài 2: Chọn kết quả đúng:</w:t></w:r><w:r><w:br/></w:r><w:r><w:t>A. 10 B. 20 C. 30 D. 40</w:t></w:r></w:p>

    <w:p><w:r><w:t>Phần II. Đúng sai</w:t></w:r></w:p>
    <w:p><w:r><w:t>Question 3: Xét tính đúng sai của hàm số $y = x^2$:</w:t></w:r></w:p>
    <w:p><w:r><w:t>a) Đồng biến trên $(0; +\\infty)$   b) Nghịch biến trên $(0; +\\infty)$</w:t></w:r></w:p>
    <w:p><w:r><w:t>c) Có cực tiểu tại $x=0$   d) Giá trị nhỏ nhất bằng $1$</w:t></w:r></w:p>

    <w:p><w:r><w:t>Câu 4. Xét mệnh đề tiếp theo:</w:t></w:r></w:p>
    <w:p><w:r><w:t>a) Ý 1 b) Ý 2 c) Ý 3 d) Ý 4</w:t></w:r></w:p>

    <w:p><w:r><w:t>Phần III. Trả lời ngắn</w:t></w:r></w:p>
    <w:p><w:r><w:t>Câu 15: Tính giá trị $x$ thỏa $4x + 5 = 0$.</w:t></w:r></w:p>
    <w:p><w:r><w:t>Câu 16. Tính diện tích tam giác.</w:t></w:r></w:p>

    <w:p><w:r><w:t>Phần IV. Tự luận</w:t></w:r></w:p>
    <w:p><w:r><w:t>Câu 17: Chứng minh $$a^2 + b^2 \\ge 2ab$$.</w:t></w:r></w:p>
    <w:p><w:r><w:t>Lời giải: Xét $(a-b)^2 \\ge 0$.</w:t></w:r></w:p>

    <w:p><w:r><w:t>HẾT</w:t></w:r></w:p>
    <w:tbl>
      <w:tr><w:tc><w:p><w:r><w:t>2</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>B</w:t></w:r></w:p></w:tc></w:tr>
      <w:tr><w:tc><w:p><w:r><w:t>3: a-Đ, b-S, c-Đ, d-S</w:t></w:r></w:p></w:tc></w:tr>
      <w:tr><w:tc><w:p><w:r><w:t>4a-Đ 4b-Đ 4c-S 4d-S</w:t></w:r></w:p></w:tc></w:tr>
      <w:tr><w:tc><w:p><w:r><w:t>15. -1,25</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>16: 25,5</w:t></w:r></w:p></w:tc></w:tr>
    </w:tbl>
  </w:body>
</w:document>`;

    const buf = await buildMockDocx({ documentXml });
    const parsed = await parseDocxExam(buf, async () => "");

    expect(parsed.sections).toHaveLength(4);
    expect(parsed.questions).toHaveLength(7);

    // Q1: tabbed inline + underline C + locked #D
    const q1 = parsed.questions[0];
    expect(q1.type).toBe("MCQ");
    expect(q1.correctAnswer).toBe("C");
    expect(q1.options).toHaveLength(4);
    expect((q1.options as Array<{ key: string; locked?: boolean }>).find((o) => o.key === "D")?.locked).toBe(true);

    // Q2: <w:br/> separated + single-space inline + Word 2-col table HẾT key (2 -> B)
    const q2 = parsed.questions[1];
    expect(q2.type).toBe("MCQ");
    expect(q2.options).toHaveLength(4);
    expect(q2.correctAnswer).toBe("B");

    // Q3: Question 3: + horizontal a)-d) + grouped HẾT table (3: a-Đ, b-S, c-Đ, d-S)
    const q3 = parsed.questions[2];
    expect(q3.type).toBe("TRUE_FALSE");
    expect(q3.correctAnswer).toEqual({ a: true, b: false, c: true, d: false });

    // Q4: single-space horizontal a)-d) + compact HẾT table (4a-Đ 4b-Đ 4c-S 4d-S)
    const q4 = parsed.questions[3];
    expect(q4.type).toBe("TRUE_FALSE");
    expect(q4.correctAnswer).toEqual({ a: true, b: true, c: false, d: false });

    // Q15 & Q16: SHORT_ANSWER from HẾT table ("15. -1,25", "16: 25,5")
    const q15 = parsed.questions[4];
    expect(q15.type).toBe("SHORT_ANSWER");
    expect(q15.correctAnswer).toEqual(["-1,25"]);

    const q16 = parsed.questions[5];
    expect(q16.type).toBe("SHORT_ANSWER");
    expect(q16.correctAnswer).toEqual(["25,5"]);

    // Q17: question without MCQ/TF options defaults to SHORT_ANSWER with $$math$$ and Lời giải
    const q17 = parsed.questions[6];
    expect(q17.type).toBe("SHORT_ANSWER");
    expect(q17.promptHtml).toContain("$$a^2 + b^2 \\ge 2ab$$");
    expect(q17.explanationHtml).toContain("$(a-b)^2 \\ge 0$");
  });
});

describe("parseExamFromPlainText (PDF text pipeline)", () => {
  it("parses SHORT_ANSWER questions (never ESSAY) alongside MCQ from extracted PDF text", () => {
    const text = `
Phần 1. Trắc nghiệm
Câu 1. Thủ đô của Việt Nam là:
A. Huế
*B. Hà Nội
C. Đà Nẵng
D. Cần Thơ

Phần 2. Trả lời ngắn
Câu 2. Tính nghiệm của phương trình 4x + 5 = 0.
Đáp án: -1,25 | -5/4

Câu 3. Một câu hỏi không có lựa chọn A-D hay a-d tự động nhận là Trả lời ngắn.
`;
    const parsed = parseExamFromPlainText(text);
    expect(parsed.questions).toHaveLength(3);
    expect(parsed.questions[0].type).toBe("MCQ");
    expect(parsed.questions[0].correctAnswer).toBe("B");
    expect(parsed.questions[1].type).toBe("SHORT_ANSWER");
    expect(parsed.questions[1].correctAnswer).toEqual(["-1,25", "-5/4"]);
    expect(parsed.questions[2].type).toBe("SHORT_ANSWER");
  });
});
