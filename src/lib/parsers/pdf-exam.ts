import type { ParsedExamResult } from "@/lib/types/exam";
import {
  parseStyledParagraphsToExam,
  type CharStyle,
  type StyledParagraph,
} from "./docx-exam";

const PLAIN_STYLE: CharStyle = { bold: false, underline: false, isRed: false };
const PAGE_FOOTER_RE = /^(?:Trang|Page)\s+\d+(?:\s*\/\s*\d+)?$/i;

export function parseExamFromPlainText(rawText: string): ParsedExamResult {
  const normalized = rawText
    .replace(/\r\n?/g, "\n")
    .replace(/\u00A0/g, " ");
  const lines = normalized.split("\n");
  const paragraphs: StyledParagraph[] = [];

  for (const line of lines) {
    if (PAGE_FOOTER_RE.test(line.trim())) continue;
    paragraphs.push({
      text: line,
      styles: Array.from({ length: line.length }, () => PLAIN_STYLE),
      images: [],
    });
  }

  return parseStyledParagraphsToExam(paragraphs);
}

export async function parsePdfExam(buffer: Buffer): Promise<ParsedExamResult> {
  // Dynamically require pdf-parse so Vitest/Next bundler never trips on pdf-parse's test fixture look-up
  // @ts-expect-error pdf-parse does not ship TypeScript declarations
  const pdfParseMod = await import("pdf-parse");
  const pdfParse =
    (pdfParseMod as unknown as { default?: (b: Buffer) => Promise<{ text: string }> })
      .default ?? (pdfParseMod as unknown as (b: Buffer) => Promise<{ text: string }>);
  const data = await pdfParse(buffer);
  return parseExamFromPlainText(data.text || "");
}
