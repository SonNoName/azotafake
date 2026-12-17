import path from "node:path";
import JSZip from "jszip";
import { XMLParser } from "fast-xml-parser";
import type {
  CorrectAnswerData,
  McqOptionItem,
  ParsedExamResult,
  ParsedQuestion,
  ParsedSection,
  QuestionType,
  TrueFalseSubItem,
} from "@/lib/types/exam";

export interface CharStyle {
  bold: boolean;
  underline: boolean;
  isRed: boolean;
}

export interface StyledParagraph {
  text: string;
  styles: CharStyle[];
  images: string[];
}

const DEFAULT_STYLE: CharStyle = { bold: false, underline: false, isRed: false };

const MIME_BY_IMAGE_EXT: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
};

function isRedHex(val: string | undefined): boolean {
  if (!val) return false;
  const clean = val.trim().replace(/^#/, "");
  if (/^red$/i.test(clean)) return true;
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return r >= 170 && g <= 70 && b <= 70;
}

function escapeHtmlPreservingBreaksAndImages(
  raw: string,
  images: string[]
): string {
  const BR_TOKEN = "\uE000";
  const normalized = raw
    .replace(/\[\s*<br\s*\/?>\s*\]/gi, BR_TOKEN)
    .replace(/<br\s*\/?>/gi, BR_TOKEN)
    .replace(/\n/g, BR_TOKEN);

  const escaped = normalized
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .split(BR_TOKEN)
    .join("<br/>");

  return escaped.replace(/\uFFFC(\d+)\uFFFD/g, (_m, idxStr) => {
    const idx = Number(idxStr);
    return images[idx] ?? "";
  });
}

function sliceStyled(
  p: StyledParagraph,
  start: number,
  end = p.text.length
): StyledParagraph {
  return {
    text: p.text.slice(start, end),
    styles: p.styles.slice(start, end),
    images: p.images,
  };
}

function trimStyled(p: StyledParagraph): StyledParagraph {
  let start = 0;
  let end = p.text.length;
  while (start < end && /\s/.test(p.text[start])) start++;
  while (end > start && /\s/.test(p.text[end - 1])) end--;
  return sliceStyled(p, start, end);
}

const SECTION_START_RE =
  /^(?:(?:Phần|Phan|Nhóm|Nhom|Part)\s+(?:[IVX\d]+|[A-Z])(?:\s*[\.:–-]|\s|$)|[IVX]+\.\s+)/i;
const QUESTION_START_RE =
  /^(?:(?:Câu|Cau|Bài|Bai|Question)\s*\d+\s*[\.:]|\d+\s*\.)\s*/i;
const STRUCTURAL_LINE_RE =
  /^(?:(?:Phần|Phan|Nhóm|Nhom|Part)\s+(?:[IVX\d]+|[A-Z])(?:\s*[\.:–-]|\s|$)|[IVX]+\.\s+|(?:Câu|Cau|Bài|Bai|Question)\s*\d+\s*[\.:]|\d+\s*\.\s+|(\*)?(#)?[A-H][\.:]\s+|(\*)?[a-h]\)\s+|(?:Lời giải|Loi giai|Hướng dẫn|Giải thích|Đáp án|Dap an|ĐS|KQ)\b|[-—–_\s*]*HẾT[-—–_\s*.!]*$)/i;

/**
 * Split paragraphs containing embedded `\n` (from Word <w:br/>) whenever a line break
 * precedes a structural marker (question, option, section, explanation, HẾT).
 */
function splitEmbeddedStructuralNewlines(p: StyledParagraph): StyledParagraph[] {
  if (!p.text.includes("\n")) return [p];
  const splitPoints: number[] = [0];
  let idx = 0;
  while ((idx = p.text.indexOf("\n", idx)) !== -1) {
    const rest = p.text.slice(idx + 1).trimStart();
    if (STRUCTURAL_LINE_RE.test(rest)) {
      splitPoints.push(idx + 1);
    }
    idx += 1;
  }
  if (splitPoints.length <= 1) return [p];
  const out: StyledParagraph[] = [];
  for (let i = 0; i < splitPoints.length; i++) {
    const s = splitPoints[i];
    const e = i + 1 < splitPoints.length ? splitPoints[i + 1] : p.text.length;
    const sub = trimStyled(sliceStyled(p, s, e));
    if (sub.text) out.push(sub);
  }
  return out;
}

/**
 * Split horizontal inline options on a single paragraph/line:
 * - Question prompt + inline `A. ... B. ...` separated by tab or 2+ spaces
 * - MCQ options `A. 1   B. 2   C. 3   D. 4` (tabs, 2+ spaces, or sequential A..H with spaces)
 * - True/False sub-items `a) ...   b) ...   c) ...   d) ...` (tabs, 2+ spaces, or sequential a..h)
 */
function splitInlineOptions(p: StyledParagraph): StyledParagraph[] {
  const trimmed = trimStyled(p);
  if (!trimmed.text) return [];

  // Case 1: Question header + inline options on the same line (separated by tab or 2+ spaces)
  if (QUESTION_START_RE.test(trimmed.text)) {
    const inlineOptAfterTabOrSpaces =
      /(?:\t+|\s{2,})(?=(\*)?(#)?(?:A[\.:]|a\))\s+)/.exec(trimmed.text);
    if (inlineOptAfterTabOrSpaces) {
      const splitAt =
        inlineOptAfterTabOrSpaces.index + inlineOptAfterTabOrSpaces[0].length;
      const head = trimStyled(sliceStyled(trimmed, 0, splitAt));
      const tail = trimStyled(sliceStyled(trimmed, splitAt));
      return [
        ...(head.text ? [head] : []),
        ...(tail.text ? splitInlineOptions(tail) : []),
      ];
    }
    return [trimmed];
  }

  // Case 2: Line starts with MCQ option A..H
  if (/^(\*)?(#)?[A-H][\.:]\s+/.test(trimmed.text)) {
    const splitIndices: number[] = [0];
    // Pass 2a: split on tab or 2+ spaces before any option label
    const wideRegex = /(?:\t+|\s{2,})(?=(\*)?(#)?[A-H][\.:]\s+)/g;
    let match: RegExpExecArray | null;
    while ((match = wideRegex.exec(trimmed.text)) !== null) {
      const optStart = match.index + match[0].length;
      if (optStart > 0 && !splitIndices.includes(optStart)) {
        splitIndices.push(optStart);
      }
    }

    // Pass 2b: if no tabs/2+ spaces found, check sequential A. -> B. -> C. -> D. separated by single space
    if (splitIndices.length === 1 && /^(\*)?(#)?A[\.:]\s+/.test(trimmed.text)) {
      const seqKeys = ["B", "C", "D", "E", "F", "G", "H"];
      let searchFrom = 2;
      for (const k of seqKeys) {
        const re = new RegExp(`\\s+(?=(\\*?)(#?)${k}[\\.:]\\s+)`);
        const sub = trimmed.text.slice(searchFrom);
        const m = re.exec(sub);
        if (!m) break;
        const optStart = searchFrom + m.index + m[0].length;
        if (!splitIndices.includes(optStart)) splitIndices.push(optStart);
        searchFrom = optStart + 2;
      }
    }

    if (splitIndices.length <= 1) return [trimmed];
    splitIndices.sort((a, b) => a - b);

    const parts: StyledParagraph[] = [];
    for (let i = 0; i < splitIndices.length; i++) {
      const s = splitIndices[i];
      const e = i + 1 < splitIndices.length ? splitIndices[i + 1] : trimmed.text.length;
      const sub = trimStyled(sliceStyled(trimmed, s, e));
      if (sub.text) parts.push(sub);
    }
    return parts;
  }

  // Case 3: Line starts with True/False sub-item a)..h)
  if (/^(\*)?[a-h]\)\s+/.test(trimmed.text)) {
    const splitIndices: number[] = [0];
    const wideRegex = /(?:\t+|\s{2,})(?=(\*)?[a-h]\)\s+)/g;
    let match: RegExpExecArray | null;
    while ((match = wideRegex.exec(trimmed.text)) !== null) {
      const optStart = match.index + match[0].length;
      if (optStart > 0 && !splitIndices.includes(optStart)) {
        splitIndices.push(optStart);
      }
    }

    // Sequential a) -> b) -> c) -> d) separated by single space
    if (splitIndices.length === 1 && /^(\*)?a\)\s+/.test(trimmed.text)) {
      const seqKeys = ["b", "c", "d", "e", "f", "g", "h"];
      let searchFrom = 2;
      for (const k of seqKeys) {
        const re = new RegExp(`\\s+(?=(\\*?)${k}\\)\\s+)`);
        const sub = trimmed.text.slice(searchFrom);
        const m = re.exec(sub);
        if (!m) break;
        const optStart = searchFrom + m.index + m[0].length;
        if (!splitIndices.includes(optStart)) splitIndices.push(optStart);
        searchFrom = optStart + 2;
      }
    }

    if (splitIndices.length <= 1) return [trimmed];
    splitIndices.sort((a, b) => a - b);

    const parts: StyledParagraph[] = [];
    for (let i = 0; i < splitIndices.length; i++) {
      const s = splitIndices[i];
      const e = i + 1 < splitIndices.length ? splitIndices[i + 1] : trimmed.text.length;
      const sub = trimStyled(sliceStyled(trimmed, s, e));
      if (sub.text) parts.push(sub);
    }
    return parts;
  }

  return [trimmed];
}

interface DraftMcqOption {
  key: string;
  html: string;
  locked: boolean;
  hasStar: boolean;
  hasRed: boolean;
  hasUnderline: boolean;
  hasBold: boolean;
}

interface DraftTfOption {
  key: string;
  html: string;
  hasStar: boolean;
  hasRed: boolean;
  hasUnderline: boolean;
  hasBold: boolean;
}

interface DraftQuestion {
  tempId: string;
  declaredNum: number;
  sectionTempId: string | null;
  sectionHintType: QuestionType | null;
  promptParts: string[];
  explanationParts: string[];
  inExplanation: boolean;
  mcqOptions: DraftMcqOption[];
  tfOptions: DraftTfOption[];
  shortAnswerKeys: string[];
}

function parseTrueFalseToken(tok: string): boolean {
  return /^(?:đ|đúng|true|t|1)$/i.test(tok.trim());
}

function parseHetLine(
  lineText: string,
  endTableMcq: Map<number, string>,
  endTableTf: Map<number, Record<string, boolean>>,
  endTableShort: Map<number, string[]>
): void {
  let working = lineText.trim();
  if (!working) return;

  // 1. Grouped True/False: "3: a-Đ, b-S, c-Đ, d-S" or "Câu 3. a) Đ, b) S, c) Đ, d) S"
  const groupedTfRe =
    /(?:Câu\s*)?\b(\d+)\s*[:.\-–)]\s*((?:[a-h]\s*[-.:)\s]\s*(?:[Đđ]úng|[Ss]ai|[Tt]rue|[Ff]alse|[ĐđSs])(?=\s|$|,|;)[,\s;/]*)+)/g;
  working = working.replace(groupedTfRe, (_full, qNumStr: string, body: string) => {
    const qNum = Number(qNumStr);
    const existing = endTableTf.get(qNum) ?? {};
    const itemRe =
      /([a-h])\s*[-.:)\s]\s*([Đđ]úng|[Ss]ai|[Tt]rue|[Ff]alse|[ĐđSs])(?=\s|$|,|;)/g;
    let im: RegExpExecArray | null;
    while ((im = itemRe.exec(body)) !== null) {
      existing[im[1].toLowerCase()] = parseTrueFalseToken(im[2]);
    }
    endTableTf.set(qNum, existing);
    return " ";
  });

  // 2. Compact True/False: "3a-Đ 3b-S 3c-Đ 3d-S" or "3a: Đ, 3b: S"
  const compactTfRe =
    /\b(\d+)\s*([a-h])\s*[-.:)\s]*([Đđ]úng|[Ss]ai|[Tt]rue|[Ff]alse|[ĐđSs])(?=\s|$|,|;)/g;
  working = working.replace(
    compactTfRe,
    (_full, qNumStr: string, subKey: string, valStr: string) => {
      const qNum = Number(qNumStr);
      const existing = endTableTf.get(qNum) ?? {};
      existing[subKey.toLowerCase()] = parseTrueFalseToken(valStr);
      endTableTf.set(qNum, existing);
      return " ";
    }
  );

  // 3. MCQ pairs: "1-A", "2.B", "3 C", "Câu 4: D"
  const mcqPairRe = /(?:Câu\s*)?\b(\d+)\s*[-.:)\s]\s*([A-H])(?=\s|$|,|;)/g;
  working = working.replace(mcqPairRe, (_full, qNumStr: string, optKey: string) => {
    endTableMcq.set(Number(qNumStr), optKey.toUpperCase());
    return " ";
  });

  // 4. Short Answer pairs: "15. -1,25", "15: 25,5", "Câu 16: -1,25 | -5/4", "17 - 3/4"
  const shortPairRe =
    /(?:Câu\s*)?\b(\d+)\s*(?:[:.]|\s+[-–]\s+)\s*([+-]?\d+(?:[.,/]\d+)?(?:\s*\|\s*[+-]?\d+(?:[.,/]\d+)?)*)(?=\s|$|;)/g;
  let sm: RegExpExecArray | null;
  while ((sm = shortPairRe.exec(working)) !== null) {
    const qNum = Number(sm[1]);
    if (endTableMcq.has(qNum) || endTableTf.has(qNum)) continue;
    const vals = sm[2]
      .split("|")
      .map((s) => s.trim())
      .filter(Boolean);
    if (vals.length > 0) {
      endTableShort.set(qNum, vals);
    }
  }
}

export function parseStyledParagraphsToExam(
  rawParagraphs: StyledParagraph[]
): ParsedExamResult {
  const paragraphs: StyledParagraph[] = [];
  for (const raw of rawParagraphs) {
    for (const seg of splitEmbeddedStructuralNewlines(raw)) {
      paragraphs.push(...splitInlineOptions(seg));
    }
  }

  const sections: ParsedSection[] = [];
  const drafts: DraftQuestion[] = [];
  const warnings: string[] = [];

  const endTableMcq = new Map<number, string>();
  const endTableTf = new Map<number, Record<string, boolean>>();
  const endTableShort = new Map<number, string[]>();

  let currentSection: ParsedSection | null = null;
  let currentSectionHasQuestions = false;
  let currentQuestion: DraftQuestion | null = null;
  let afterHet = false;
  let pendingHetQNum: number | null = null;

  const sectionRegex =
    /^(?:(Phần|Phan|Nhóm|Nhom|Part)\s+([IVX\d]+|[A-Z])(?:\s*[\.:–-]\s*(.*)|\s+(.*)|$)|([IVX]+)\.\s+(.*))$/i;
  const questionRegex =
    /^(?:(?:Câu|Cau|Bài|Bai|Question)\s*(\d+)\s*[\.:]|(\d+)\s*\.)\s*(.*)$/i;
  const hetRegex = /^[-—–_\s*]*HẾT[-—–_\s*.!]*$/i;
  const explanationRegex =
    /^(?:Lời giải|Loi giai|Hướng dẫn(?:\s+giải|\s+chi tiết)?|Giải thích(?:\s+chi tiết)?)\s*[:.]?\s*(.*)$/i;
  const shortAnswerKeyRegex = /^(?:Đáp án|Dap an|ĐS|KQ)\s*[:=]\s*(.+)$/i;
  const mcqOptRegex = /^(\*)?(#)?([A-H])[\.:]\s*(.*)$/;
  const tfOptRegex = /^(\*)?([a-h])\)\s*(.*)$/;

  for (const p of paragraphs) {
    const lineText = p.text.trim();
    if (!lineText) continue;

    if (!afterHet && hetRegex.test(lineText)) {
      afterHet = true;
      currentQuestion = null;
      continue;
    }

    if (afterHet) {
      // Support 2-column Word answer tables where cell 1 is "15" and cell 2 is "A" / "-1,25" / "a-Đ, b-S..."
      if (/^(?:Câu\s*)?\d+\s*[\.:]?$/i.test(lineText)) {
        pendingHetQNum = Number(lineText.replace(/\D/g, ""));
        continue;
      }
      if (pendingHetQNum !== null) {
        const qNum = pendingHetQNum;
        pendingHetQNum = null;
        if (/^[A-H]$/i.test(lineText)) {
          endTableMcq.set(qNum, lineText.toUpperCase());
          continue;
        }
        if (/^[a-h]\s*[-.:)\s]\s*(?:[Đđ]úng|[Ss]ai|[Tt]rue|[Ff]alse|[ĐđSs])/i.test(lineText)) {
          parseHetLine(`${qNum}: ${lineText}`, endTableMcq, endTableTf, endTableShort);
          continue;
        }
        if (/^[+-]?\d+(?:[.,/]\d+)?(?:\s*\|\s*[+-]?\d+(?:[.,/]\d+)?)*$/.test(lineText)) {
          endTableShort.set(
            qNum,
            lineText.split("|").map((s) => s.trim()).filter(Boolean)
          );
          continue;
        }
      }

      parseHetLine(lineText, endTableMcq, endTableTf, endTableShort);
      continue;
    }

    // 1. Check Section header
    const secMatch = SECTION_START_RE.test(lineText) ? lineText.match(sectionRegex) : null;
    if (secMatch) {
      currentQuestion = null;
      const title = lineText;
      currentSection = {
        tempId: `sec_${sections.length + 1}`,
        title,
        passageHtml: null,
        keepTogether: true,
        orderIndex: sections.length,
      };
      sections.push(currentSection);
      currentSectionHasQuestions = false;
      continue;
    }

    // 2. Check Question header ("Câu 1.", "Câu 1:", "Bài 1.", "Question 1.", "1.")
    const qMatch = lineText.match(questionRegex);
    if (qMatch) {
      const declaredNum = Number(qMatch[1] || qMatch[2]);
      const restText = qMatch[3] ?? "";
      const prefixLen = lineText.length - restText.length;
      const trimmedP = trimStyled(p);
      const bodyStyled = trimStyled(sliceStyled(trimmedP, prefixLen));
      const bodyHtml = escapeHtmlPreservingBreaksAndImages(
        bodyStyled.text,
        bodyStyled.images
      );

      let sectionHintType: QuestionType | null = null;
      if (currentSection) {
        const t = currentSection.title.toLowerCase();
        if (t.includes("trả lời ngắn") || t.includes("điền")) {
          sectionHintType = "SHORT_ANSWER";
        } else if (t.includes("tự luận")) {
          sectionHintType = "ESSAY";
        }
      }

      currentSectionHasQuestions = true;
      currentQuestion = {
        tempId: `q_${drafts.length + 1}`,
        declaredNum,
        sectionTempId: currentSection?.tempId ?? null,
        sectionHintType,
        promptParts: bodyHtml ? [bodyHtml] : [],
        explanationParts: [],
        inExplanation: false,
        mcqOptions: [],
        tfOptions: [],
        shortAnswerKeys: [],
      };
      drafts.push(currentQuestion);
      continue;
    }

    // If inside a section before any question -> reading passage!
    if (currentSection && !currentSectionHasQuestions && !currentQuestion) {
      const html = escapeHtmlPreservingBreaksAndImages(p.text.trim(), p.images);
      currentSection.passageHtml = currentSection.passageHtml
        ? `${currentSection.passageHtml}<br/>${html}`
        : html;
      continue;
    }

    if (!currentQuestion) {
      continue;
    }

    // 3. Check Explanation keyword ("Lời giải:", "Hướng dẫn chi tiết:")
    const expMatch = lineText.match(explanationRegex);
    if (expMatch) {
      currentQuestion.inExplanation = true;
      if (expMatch[1]?.trim()) {
        const prefixLen = lineText.length - expMatch[1].length;
        const trimmedP = trimStyled(p);
        const bodyStyled = trimStyled(sliceStyled(trimmedP, prefixLen));
        currentQuestion.explanationParts.push(
          escapeHtmlPreservingBreaksAndImages(bodyStyled.text, bodyStyled.images)
        );
      }
      continue;
    }

    if (currentQuestion.inExplanation) {
      currentQuestion.explanationParts.push(
        escapeHtmlPreservingBreaksAndImages(lineText, p.images)
      );
      continue;
    }

    // 4. Check explicit Short Answer key ("Đáp án: -1,25 | -5/4")
    const saMatch = lineText.match(shortAnswerKeyRegex);
    if (
      saMatch &&
      currentQuestion.mcqOptions.length === 0 &&
      currentQuestion.tfOptions.length === 0
    ) {
      currentQuestion.shortAnswerKeys = saMatch[1]
        .split("|")
        .map((s) => s.trim())
        .filter(Boolean);
      continue;
    }

    // 5. Check MCQ option ("A. ...", "*A. ...", "#D. ...", "*#D. ...")
    const mcqMatch = lineText.match(mcqOptRegex);
    if (mcqMatch) {
      const hasStar = Boolean(mcqMatch[1]);
      const locked = Boolean(mcqMatch[2]);
      const key = mcqMatch[3].toUpperCase();
      const trimmedP = trimStyled(p);
      const prefixLen = lineText.length - mcqMatch[4].length;
      const bodyStyled = trimStyled(sliceStyled(trimmedP, prefixLen));

      const hasRed = trimmedP.styles.some((s) => s.isRed);
      const hasUnderline = trimmedP.styles.some((s) => s.underline);
      const hasBold = trimmedP.styles.some((s) => s.bold);

      currentQuestion.mcqOptions.push({
        key,
        html: escapeHtmlPreservingBreaksAndImages(
          bodyStyled.text,
          bodyStyled.images
        ),
        locked,
        hasStar,
        hasRed,
        hasUnderline,
        hasBold,
      });
      continue;
    }

    // 6. Check True/False sub-item ("a) ...", "*a) ...")
    const tfMatch = lineText.match(tfOptRegex);
    if (tfMatch) {
      const hasStar = Boolean(tfMatch[1]);
      const key = tfMatch[2].toLowerCase();
      const trimmedP = trimStyled(p);
      const prefixLen = lineText.length - tfMatch[3].length;
      const bodyStyled = trimStyled(sliceStyled(trimmedP, prefixLen));

      const hasRed = trimmedP.styles.some((s) => s.isRed);
      const hasUnderline = trimmedP.styles.some((s) => s.underline);
      const hasBold = trimmedP.styles.some((s) => s.bold);

      currentQuestion.tfOptions.push({
        key,
        html: escapeHtmlPreservingBreaksAndImages(
          bodyStyled.text,
          bodyStyled.images
        ),
        hasStar,
        hasRed,
        hasUnderline,
        hasBold,
      });
      continue;
    }

    // 7. Continuation line for prompt (or last option if options already started)
    const contHtml = escapeHtmlPreservingBreaksAndImages(lineText, p.images);
    if (currentQuestion.tfOptions.length > 0) {
      const last =
        currentQuestion.tfOptions[currentQuestion.tfOptions.length - 1];
      last.html = `${last.html}<br/>${contHtml}`;
    } else if (currentQuestion.mcqOptions.length > 0) {
      const last =
        currentQuestion.mcqOptions[currentQuestion.mcqOptions.length - 1];
      last.html = `${last.html}<br/>${contHtml}`;
    } else {
      currentQuestion.promptParts.push(contHtml);
    }
  }

  // Finalize questions
  const questions: ParsedQuestion[] = drafts.map((d, idx) => {
    const promptHtml = d.promptParts.join("<br/>") || `Câu ${idx + 1}`;
    const explanationHtml =
      d.explanationParts.length > 0 ? d.explanationParts.join("<br/>") : null;

    if (d.tfOptions.length > 0) {
      const tableTf = endTableTf.get(d.declaredNum) ?? endTableTf.get(idx + 1);
      const allBold = d.tfOptions.every((o) => o.hasBold);
      const items: TrueFalseSubItem[] = d.tfOptions.map((o) => {
        let isTrue = false;
        if (tableTf && typeof tableTf[o.key] === "boolean") {
          isTrue = tableTf[o.key];
        } else if (
          o.hasStar ||
          o.hasRed ||
          o.hasUnderline ||
          (o.hasBold && !allBold)
        ) {
          isTrue = true;
        }
        return { key: o.key, html: o.html, isTrue };
      });

      const correctMap: Record<string, boolean> = {};
      for (const item of items) correctMap[item.key] = item.isTrue;

      return {
        tempId: d.tempId,
        sectionTempId: d.sectionTempId,
        orderIndex: idx,
        type: "TRUE_FALSE",
        promptHtml,
        points: 1.0,
        options: items,
        correctAnswer: correctMap,
        explanationHtml,
      };
    }

    if (d.mcqOptions.length > 0) {
      const options: McqOptionItem[] = d.mcqOptions.map((o) => ({
        key: o.key,
        html: o.html,
        locked: o.locked,
      }));

      let correctKey: string | null = null;
      const starred = d.mcqOptions.filter((o) => o.hasStar);
      if (starred.length === 1) {
        correctKey = starred[0].key;
      }
      if (!correctKey) {
        const fromTable =
          endTableMcq.get(d.declaredNum) ?? endTableMcq.get(idx + 1);
        if (fromTable) correctKey = fromTable;
      }
      if (!correctKey) {
        const reds = d.mcqOptions.filter((o) => o.hasRed);
        const underlines = d.mcqOptions.filter((o) => o.hasUnderline);
        const bolds = d.mcqOptions.filter((o) => o.hasBold);
        if (reds.length === 1) correctKey = reds[0].key;
        else if (underlines.length === 1) correctKey = underlines[0].key;
        else if (bolds.length === 1) correctKey = bolds[0].key;
      }

      if (!correctKey) {
        warnings.push(
          `Câu ${d.declaredNum}: Chưa nhận diện được đáp án đúng, vui lòng chọn thủ công.`
        );
      }

      return {
        tempId: d.tempId,
        sectionTempId: d.sectionTempId,
        orderIndex: idx,
        type: "MCQ",
        promptHtml,
        points: 0.25,
        options,
        correctAnswer: (correctKey as CorrectAnswerData) ?? null,
        explanationHtml,
      };
    }

    const tableShort =
      endTableShort.get(d.declaredNum) ?? endTableShort.get(idx + 1);
    const resolvedShortKeys =
      d.shortAnswerKeys.length > 0
        ? d.shortAnswerKeys
        : tableShort && tableShort.length > 0
          ? tableShort
          : [];

    if (resolvedShortKeys.length > 0 || d.sectionHintType === "SHORT_ANSWER") {
      return {
        tempId: d.tempId,
        sectionTempId: d.sectionTempId,
        orderIndex: idx,
        type: "SHORT_ANSWER",
        promptHtml,
        points: 0.5,
        options: null,
        correctAnswer: resolvedShortKeys.length > 0 ? resolvedShortKeys : [""],
        explanationHtml,
      };
    }

    return {
      tempId: d.tempId,
      sectionTempId: d.sectionTempId,
      orderIndex: idx,
      type: "ESSAY",
      promptHtml,
      points: 1.0,
      options: null,
      correctAnswer: null,
      explanationHtml,
    };
  });

  return { sections, questions, warnings };
}

type OrderedXmlNode = Record<string, unknown>;

function getAttrs(node: OrderedXmlNode): Record<string, string> {
  return (node[":@"] as Record<string, string>) ?? {};
}

function parseRunStyle(rPrChildren: OrderedXmlNode[]): CharStyle {
  let bold = false;
  let underline = false;
  let isRed = false;

  for (const child of rPrChildren) {
    const attrs = getAttrs(child);
    if ("w:b" in child) {
      const val = attrs["@_w:val"];
      if (val !== "false" && val !== "0") bold = true;
    }
    if ("w:u" in child) {
      const val = attrs["@_w:val"];
      if (val !== "none" && val !== "false" && val !== "0") underline = true;
    }
    if ("w:color" in child) {
      if (isRedHex(attrs["@_w:val"])) isRed = true;
    }
  }
  return { bold, underline, isRed };
}

function findEmbedIdsInNodes(nodes: OrderedXmlNode[]): string[] {
  const rIds: string[] = [];
  for (const node of nodes) {
    const attrs = getAttrs(node);
    if ("a:blip" in node && attrs["@_r:embed"]) {
      rIds.push(attrs["@_r:embed"]);
    }
    if ("v:imagedata" in node && attrs["@_r:id"]) {
      rIds.push(attrs["@_r:id"]);
    }
    for (const [key, val] of Object.entries(node)) {
      if (key !== ":@" && Array.isArray(val)) {
        rIds.push(...findEmbedIdsInNodes(val as OrderedXmlNode[]));
      }
    }
  }
  return rIds;
}

function extractTextFromWT(wtChildren: OrderedXmlNode[]): string {
  let out = "";
  for (const child of wtChildren) {
    if ("#text" in child) {
      out += String(child["#text"] ?? "");
    }
  }
  return out;
}

export async function parseDocxExam(
  buffer: Buffer,
  uploadImage: (
    name: string,
    buf: Buffer,
    mime: string
  ) => Promise<string>
): Promise<ParsedExamResult> {
  const zip = await JSZip.loadAsync(buffer);
  const docXmlFile = zip.file("word/document.xml");
  if (!docXmlFile) {
    throw new Error("Tệp .docx không hợp lệ (thiếu word/document.xml).");
  }

  const relMap = new Map<string, string>();
  const relsFile = zip.file("word/_rels/document.xml.rels");
  if (relsFile) {
    const relsXml = await relsFile.async("string");
    const relParser = new XMLParser({
      ignoreAttributes: false,
      attributeNamePrefix: "@_",
    });
    const relObj = relParser.parse(relsXml);
    const relsRaw = relObj?.Relationships?.Relationship;
    const relList = Array.isArray(relsRaw)
      ? relsRaw
      : relsRaw
        ? [relsRaw]
        : [];
    for (const rel of relList) {
      if (rel["@_Id"] && rel["@_Target"]) {
        relMap.set(String(rel["@_Id"]), String(rel["@_Target"]));
      }
    }
  }

  const uploadedImageCache = new Map<string, string>();
  async function resolveImageTag(rId: string): Promise<string | null> {
    if (uploadedImageCache.has(rId)) {
      return uploadedImageCache.get(rId)!;
    }
    const target = relMap.get(rId);
    if (!target) return null;
    const normalizedPath = target.startsWith("/")
      ? target.slice(1)
      : `word/${target.replace(/^\.\//, "")}`;
    const mediaFile = zip.file(normalizedPath);
    if (!mediaFile) return null;

    const imgBuf = await mediaFile.async("nodebuffer");
    const fileName = path.basename(normalizedPath);
    const ext = path.extname(fileName).toLowerCase();
    const mime = MIME_BY_IMAGE_EXT[ext] || "image/png";
    const url = await uploadImage(fileName, imgBuf, mime);
    const tag = `<img src="${url}" alt="${fileName}" class="my-2 inline-block max-h-64 rounded" />`;
    uploadedImageCache.set(rId, tag);
    return tag;
  }

  const docXml = await docXmlFile.async("string");
  const orderedParser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: "@_",
    preserveOrder: true,
    trimValues: false,
  });
  const orderedDoc = orderedParser.parse(docXml) as OrderedXmlNode[];

  const paragraphs: StyledParagraph[] = [];

  async function processParagraphNode(
    pChildren: OrderedXmlNode[]
  ): Promise<StyledParagraph> {
    let text = "";
    const styles: CharStyle[] = [];
    const images: string[] = [];

    const appendText = (str: string, style: CharStyle) => {
      for (let i = 0; i < str.length; i++) {
        text += str[i];
        styles.push(style);
      }
    };

    const walkInline = async (nodes: OrderedXmlNode[]) => {
      for (const node of nodes) {
        if ("w:r" in node && Array.isArray(node["w:r"])) {
          const rChildren = node["w:r"] as OrderedXmlNode[];
          let style = DEFAULT_STYLE;
          for (const rc of rChildren) {
            if ("w:rPr" in rc && Array.isArray(rc["w:rPr"])) {
              style = parseRunStyle(rc["w:rPr"] as OrderedXmlNode[]);
            }
          }
          for (const rc of rChildren) {
            if ("w:t" in rc && Array.isArray(rc["w:t"])) {
              appendText(
                extractTextFromWT(rc["w:t"] as OrderedXmlNode[]),
                style
              );
            } else if ("w:tab" in rc) {
              appendText("\t", style);
            } else if ("w:br" in rc || "w:cr" in rc) {
              appendText("\n", style);
            } else if ("w:drawing" in rc || "w:pict" in rc) {
              const subNodes = (rc["w:drawing"] ??
                rc["w:pict"]) as OrderedXmlNode[];
              if (Array.isArray(subNodes)) {
                const rIds = findEmbedIdsInNodes(subNodes);
                for (const rId of rIds) {
                  const imgTag = await resolveImageTag(rId);
                  if (imgTag) {
                    const idx = images.length;
                    images.push(imgTag);
                    appendText(`\uFFFC${idx}\uFFFD`, DEFAULT_STYLE);
                  }
                }
              }
            }
          }
        } else if ("w:hyperlink" in node && Array.isArray(node["w:hyperlink"])) {
          await walkInline(node["w:hyperlink"] as OrderedXmlNode[]);
        }
      }
    };

    await walkInline(pChildren);
    return { text, styles, images };
  }

  async function walkBody(nodes: OrderedXmlNode[]) {
    for (const node of nodes) {
      if ("w:p" in node && Array.isArray(node["w:p"])) {
        paragraphs.push(
          await processParagraphNode(node["w:p"] as OrderedXmlNode[])
        );
      } else if ("w:tbl" in node && Array.isArray(node["w:tbl"])) {
        await walkBody(node["w:tbl"] as OrderedXmlNode[]);
      } else {
        for (const [k, v] of Object.entries(node)) {
          if (k !== ":@" && Array.isArray(v)) {
            await walkBody(v as OrderedXmlNode[]);
          }
        }
      }
    }
  }

  await walkBody(orderedDoc);
  return parseStyledParagraphsToExam(paragraphs);
}
