import crypto from "node:crypto";
import path from "node:path";
import JSZip from "jszip";
import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getStorageProvider } from "@/lib/storage";
import { parseDocxExam } from "@/lib/parsers/docx-exam";
import { parsePdfExam } from "@/lib/parsers/pdf-exam";

async function buildSampleDocxBuffer(): Promise<Buffer> {
  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p><w:r><w:rPr><w:b/></w:rPr><w:t>Phần I. Trắc nghiệm nhiều lựa chọn</w:t></w:r></w:p>
    <w:p><w:r><w:t>Câu 1: Cho hàm số $f(x) = x^2 - 4x + 3$. Giá trị nhỏ nhất của hàm số bằng:</w:t></w:r></w:p>
    <w:p><w:r><w:t>A. 0   </w:t></w:r><w:r><w:rPr><w:b/><w:color w:val="FF0000"/></w:rPr><w:t>B. -1</w:t></w:r><w:r><w:t>   C. 3   #D. Tất cả đều sai</w:t></w:r></w:p>
    <w:p><w:r><w:t>Lời giải: Ta có $f(x) = (x-2)^2 - 1 \\ge -1$, đạt tại $x = 2$.</w:t></w:r></w:p>

    <w:p><w:r><w:t>Câu 2. Đạo hàm của hàm số $y = \\sin(2x)$ là:</w:t></w:r></w:p>
    <w:p><w:r><w:t>A. $\\cos(2x)$\t*B. $2\\cos(2x)$\tC. $-2\\cos(2x)$\tD. $2\\sin(2x)$</w:t></w:r></w:p>

    <w:p><w:r><w:rPr><w:b/></w:rPr><w:t>Phần II. Câu trắc nghiệm đúng sai</w:t></w:r></w:p>
    <w:p><w:r><w:t>Câu 3: Cho phương trình lượng giác $\\cos x = \\frac{1}{2}$ trên đoạn $[0; 2\\pi]$:</w:t></w:r></w:p>
    <w:p><w:r><w:t>a) Phương trình có nghiệm $x = \\frac{\\pi}{3}$   b) Phương trình vô nghiệm</w:t></w:r></w:p>
    <w:p><w:r><w:t>c) Tổng các nghiệm thuộc $[0; 2\\pi]$ bằng $2\\pi$   d) Có đúng 1 nghiệm trên $[0; 2\\pi]$</w:t></w:r></w:p>

    <w:p><w:r><w:rPr><w:b/></w:rPr><w:t>Phần III. Trả lời ngắn</w:t></w:r></w:p>
    <w:p><w:r><w:t>Câu 4. Tính nghiệm của phương trình $4x + 5 = 0$ (làm tròn đến hàng phần trăm).</w:t></w:r></w:p>

    <w:p><w:r><w:rPr><w:b/></w:rPr><w:t>Phần IV. Tự luận</w:t></w:r></w:p>
    <w:p><w:r><w:t>Câu 5: Giải phương trình $$\\sqrt{x^2 - 3x + 2} = x - 1$$ và nêu điều kiện xác định.</w:t></w:r></w:p>

    <w:p><w:r><w:t>--- HẾT ---</w:t></w:r></w:p>
    <w:p><w:r><w:t>3: a-Đ, b-S, c-Đ, d-S</w:t></w:r></w:p>
    <w:p><w:r><w:t>4: -1,25 | -5/4</w:t></w:r></w:p>
  </w:body>
</w:document>`;
  const zip = new JSZip();
  zip.file("word/document.xml", documentXml);
  return zip.generateAsync({ type: "nodebuffer" });
}

export async function POST(req: Request) {
  const session = await getSessionUser();
  if (!session || session.role !== "TEACHER") {
    return NextResponse.json(
      { error: "Chỉ giáo viên mới có quyền tách đề thi." },
      { status: 403 }
    );
  }

  try {
    const isSample = new URL(req.url).searchParams.get("sample") === "1";
    if (isSample) {
      const sampleBuf = await buildSampleDocxBuffer();
      const parsed = await parseDocxExam(sampleBuf, async () => "");
      return NextResponse.json({
        sourceFileKey: null,
        sourceFileUrl: null,
        sampleTitle: "Đề mẫu minh họa 4 dạng (Bộ GD&ĐT 2025)",
        ...parsed,
      });
    }

    const formData = await req.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Vui lòng chọn tệp .docx hoặc .pdf." },
        { status: 400 }
      );
    }

    const ext = path.extname(file.name).toLowerCase();
    if (ext !== ".docx" && ext !== ".pdf") {
      return NextResponse.json(
        { error: "Bộ tách câu tự động chỉ hỗ trợ tệp .docx hoặc .pdf." },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const storage = getStorageProvider();

    // Save original source file so teacher can reference it (or switch to PDF_SHEET)
    const sourceKey = `exams/source-${Date.now()}-${crypto.randomUUID()}${ext}`;
    const storedSource = await storage.upload(
      sourceKey,
      buffer,
      file.type ||
        (ext === ".pdf"
          ? "application/pdf"
          : "application/vnd.openxmlformats-officedocument.wordprocessingml.document")
    );

    const parsed =
      ext === ".docx"
        ? await parseDocxExam(buffer, async (name, imgBuf, mime) => {
            const imgExt = path.extname(name).toLowerCase() || ".png";
            const imgKey = `exams/media-${Date.now()}-${crypto.randomUUID()}${imgExt}`;
            const saved = await storage.upload(imgKey, imgBuf, mime);
            return saved.url;
          })
        : await parsePdfExam(buffer);

    return NextResponse.json({
      sourceFileKey: storedSource.key,
      sourceFileUrl: storedSource.url,
      ...parsed,
    });
  } catch (err) {
    console.error("Exam parse error:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Lỗi khi phân tích tệp đề thi.",
      },
      { status: 500 }
    );
  }
}
