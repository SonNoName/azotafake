import type {
  ExamScoringConfig,
  GradedAttemptResult,
  GradedQuestionResult,
  McqOptionItem,
  ParsedQuestion,
  QuestionType,
  TrueFalseScoringMode,
  TrueFalseSubItem,
} from "@/lib/types/exam";

const MCQ_KEYS = ["A", "B", "C", "D", "E", "F", "G", "H"];
const TF_KEYS = ["a", "b", "c", "d", "e", "f", "g", "h"];

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

export function hasInvalidDecimalComma(raw: string): boolean {
  const trimmed = String(raw ?? "")
    .replace(/[\u2212\u2013]/g, "-")
    .trim();
  return /^[+-]?(?:\d+,\d*|\d*,\d+)$/.test(trimmed);
}

export function normalizeShortAnswer(raw: string): string {
  const collapsed = String(raw ?? "")
    .replace(/[\u2212\u2013]/g, "-")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
  if (!collapsed) return "";

  // Only '.' is accepted as a decimal separator; comma decimals remain un-converted.
  if (/^[+-]?\d+(\.\d+)?$/.test(collapsed)) {
    const num = Number(collapsed);
    if (Number.isFinite(num)) {
      return Object.is(num, -0) ? "0" : String(num);
    }
  }
  return collapsed;
}

export function applyTypeScoringConfig<
  T extends { type: QuestionType; points: number },
>(questions: T[], config: ExamScoringConfig): T[] {
  if (!config?.byType) return questions.map((q) => ({ ...q }));

  const counts: Record<QuestionType, number> = {
    MCQ: 0,
    TRUE_FALSE: 0,
    SHORT_ANSWER: 0,
    ESSAY: 0,
  };
  for (const q of questions) {
    counts[q.type] = (counts[q.type] ?? 0) + 1;
  }

  return questions.map((q) => {
    const rule = config.byType?.[q.type];
    if (!rule || !Number.isFinite(rule.value) || rule.value < 0) {
      return { ...q };
    }
    if (rule.mode === "POINTS_PER_QUESTION") {
      return { ...q, points: round4(rule.value) };
    }
    if (rule.mode === "TOTAL_FOR_TYPE") {
      const count = counts[q.type] || 0;
      return count > 0
        ? { ...q, points: round4(rule.value / count) }
        : { ...q };
    }
    return { ...q };
  });
}

export function generateBulkQuestions(opts: {
  count: number;
  type: QuestionType;
  startOrderIndex?: number;
  points?: number;
  mcqOptionCount?: number;
  trueFalseSubItemCount?: number;
  sectionTempId?: string | null;
}): ParsedQuestion[] {
  const safeCount = Math.max(0, Math.floor(opts.count));
  const startIdx = opts.startOrderIndex ?? 0;
  const defaultPoints =
    opts.points ??
    (opts.type === "MCQ"
      ? 0.25
      : opts.type === "TRUE_FALSE"
        ? 1.0
        : opts.type === "SHORT_ANSWER"
          ? 0.5
          : 1.0);

  const mcqCount = Math.min(8, Math.max(2, opts.mcqOptionCount ?? 4));
  const tfCount = Math.min(8, Math.max(1, opts.trueFalseSubItemCount ?? 4));

  const result: ParsedQuestion[] = [];
  for (let i = 0; i < safeCount; i++) {
    const orderIndex = startIdx + i;
    const tempId = `q_${Date.now()}_${orderIndex}_${Math.random().toString(36).slice(2, 7)}`;

    if (opts.type === "MCQ") {
      const options: McqOptionItem[] = MCQ_KEYS.slice(0, mcqCount).map(
        (key) => ({
          key,
          html: "",
          locked: false,
        })
      );
      result.push({
        tempId,
        sectionTempId: opts.sectionTempId ?? null,
        orderIndex,
        type: "MCQ",
        promptHtml: `Câu ${orderIndex + 1}`,
        points: defaultPoints,
        options,
        correctAnswer: "A",
        explanationHtml: null,
      });
    } else if (opts.type === "TRUE_FALSE") {
      const options: TrueFalseSubItem[] = TF_KEYS.slice(0, tfCount).map(
        (key) => ({
          key,
          html: "",
          isTrue: true,
        })
      );
      const correctMap: Record<string, boolean> = {};
      for (const item of options) correctMap[item.key] = true;
      result.push({
        tempId,
        sectionTempId: opts.sectionTempId ?? null,
        orderIndex,
        type: "TRUE_FALSE",
        promptHtml: `Câu ${orderIndex + 1}`,
        points: defaultPoints,
        options,
        correctAnswer: correctMap,
        explanationHtml: null,
      });
    } else if (opts.type === "SHORT_ANSWER") {
      result.push({
        tempId,
        sectionTempId: opts.sectionTempId ?? null,
        orderIndex,
        type: "SHORT_ANSWER",
        promptHtml: `Câu ${orderIndex + 1}`,
        points: defaultPoints,
        options: null,
        correctAnswer: [""],
        explanationHtml: null,
      });
    } else {
      result.push({
        tempId,
        sectionTempId: opts.sectionTempId ?? null,
        orderIndex,
        type: "ESSAY",
        promptHtml: `Câu ${orderIndex + 1}`,
        points: defaultPoints,
        options: null,
        correctAnswer: null,
        explanationHtml: null,
      });
    }
  }
  return result;
}

function extractMcqChoice(raw: unknown): string {
  if (typeof raw === "string") return raw.trim().toUpperCase();
  if (raw && typeof raw === "object") {
    const obj = raw as Record<string, unknown>;
    const candidate = obj.selected ?? obj.key ?? obj.answer ?? "";
    return String(candidate).trim().toUpperCase();
  }
  return "";
}

function extractTrueFalseMap(raw: unknown): Record<string, boolean> {
  if (!raw || typeof raw !== "object") return {};
  const obj = raw as Record<string, unknown>;
  const target =
    obj.answers && typeof obj.answers === "object"
      ? (obj.answers as Record<string, unknown>)
      : obj;

  const out: Record<string, boolean> = {};
  for (const [k, v] of Object.entries(target)) {
    if (typeof v === "boolean") {
      out[k.toLowerCase()] = v;
    }
  }
  return out;
}

function resolveExpectedTrueFalse(
  correctAnswer: unknown,
  options?: unknown
): Record<string, boolean> {
  if (
    correctAnswer &&
    typeof correctAnswer === "object" &&
    !Array.isArray(correctAnswer)
  ) {
    const out: Record<string, boolean> = {};
    for (const [k, v] of Object.entries(
      correctAnswer as Record<string, unknown>
    )) {
      if (typeof v === "boolean") out[k.toLowerCase()] = v;
    }
    if (Object.keys(out).length > 0) return out;
  }

  if (Array.isArray(options)) {
    const out: Record<string, boolean> = {};
    for (const item of options) {
      if (
        item &&
        typeof item === "object" &&
        typeof (item as TrueFalseSubItem).key === "string" &&
        typeof (item as TrueFalseSubItem).isTrue === "boolean"
      ) {
        out[(item as TrueFalseSubItem).key.toLowerCase()] = (
          item as TrueFalseSubItem
        ).isTrue;
      }
    }
    return out;
  }

  return {};
}

function scoreTrueFalse(
  correctCount: number,
  totalSubItems: number,
  maxPoints: number,
  mode: TrueFalseScoringMode,
  scoringConfig?: ExamScoringConfig | null
): number {
  if (totalSubItems <= 0 || correctCount <= 0) return 0;

  if (mode === "CUSTOM") {
    const steps = scoringConfig?.customTrueFalseSteps;
    if (!steps) return 0;
    const val =
      steps[correctCount] ??
      (steps as unknown as Record<string, number>)[String(correctCount)];
    return typeof val === "number" && Number.isFinite(val) ? round4(val) : 0;
  }

  if (mode === "EQUAL") {
    return round4((correctCount / totalSubItems) * maxPoints);
  }

  // GRADUATED (2025 MoET default: 10% / 25% / 50% / 100% for 4 sub-items)
  if (correctCount >= totalSubItems) return round4(maxPoints);
  if (totalSubItems === 4) {
    const weights = [0, 0.1, 0.25, 0.5, 1.0];
    return round4((weights[correctCount] ?? 0) * maxPoints);
  }
  return round4(Math.pow(0.5, totalSubItems - correctCount) * maxPoints);
}

export function gradeAttemptAnswers(
  questions: Array<{
    id: string;
    type: QuestionType;
    points: number;
    options?: unknown;
    correctAnswer: unknown;
  }>,
  answers: Map<string, unknown>,
  opts?: {
    trueFalseMode?: TrueFalseScoringMode;
    scoringConfig?: ExamScoringConfig | null;
  }
): GradedAttemptResult {
  const tfMode: TrueFalseScoringMode =
    opts?.trueFalseMode ??
    opts?.scoringConfig?.trueFalseMode ??
    "GRADUATED";

  const questionResults: GradedQuestionResult[] = [];
  let autoScore = 0;
  let maxAutoScore = 0;
  let hasPendingEssay = false;

  for (const q of questions) {
    const rawAns = answers.get(q.id);

    if (q.type === "ESSAY") {
      hasPendingEssay = true;
      questionResults.push({
        questionId: q.id,
        type: "ESSAY",
        isCorrect: null,
        pointsEarned: null,
        maxPoints: q.points,
      });
      continue;
    }

    maxAutoScore += q.points;

    if (q.type === "MCQ") {
      const expected =
        typeof q.correctAnswer === "string"
          ? q.correctAnswer.trim().toUpperCase()
          : "";
      const student = extractMcqChoice(rawAns);
      const isCorrect = Boolean(expected && student && student === expected);
      const pointsEarned = isCorrect ? round4(q.points) : 0;
      autoScore += pointsEarned;
      questionResults.push({
        questionId: q.id,
        type: "MCQ",
        isCorrect,
        pointsEarned,
        maxPoints: q.points,
      });
    } else if (q.type === "TRUE_FALSE") {
      const expectedMap = resolveExpectedTrueFalse(q.correctAnswer, q.options);
      const subKeys = Object.keys(expectedMap);
      const studentMap = extractTrueFalseMap(rawAns);

      let correctCount = 0;
      for (const k of subKeys) {
        if (typeof studentMap[k] === "boolean" && studentMap[k] === expectedMap[k]) {
          correctCount++;
        }
      }

      const isCorrect = subKeys.length > 0 && correctCount === subKeys.length;
      const pointsEarned = scoreTrueFalse(
        correctCount,
        subKeys.length,
        q.points,
        tfMode,
        opts?.scoringConfig
      );
      autoScore += pointsEarned;
      questionResults.push({
        questionId: q.id,
        type: "TRUE_FALSE",
        isCorrect,
        pointsEarned,
        maxPoints: q.points,
      });
    } else if (q.type === "SHORT_ANSWER") {
      const acceptedList: string[] = Array.isArray(q.correctAnswer)
        ? q.correctAnswer.map(String)
        : typeof q.correctAnswer === "string"
          ? q.correctAnswer
              .split("|")
              .map((s) => s.trim())
              .filter(Boolean)
          : [];

      const rawText =
        typeof rawAns === "string" || typeof rawAns === "number"
          ? String(rawAns)
          : rawAns && typeof rawAns === "object"
            ? String((rawAns as Record<string, unknown>).text ?? "")
            : "";

      const normalizedStudent = normalizeShortAnswer(rawText);
      const isCorrect =
        normalizedStudent.length > 0 &&
        acceptedList.some(
          (acc) => normalizeShortAnswer(acc) === normalizedStudent
        );
      const pointsEarned = isCorrect ? round4(q.points) : 0;
      autoScore += pointsEarned;
      questionResults.push({
        questionId: q.id,
        type: "SHORT_ANSWER",
        isCorrect,
        pointsEarned,
        maxPoints: q.points,
      });
    }
  }

  return {
    questionResults,
    autoScore: round4(autoScore),
    maxAutoScore: round4(maxAutoScore),
    hasPendingEssay,
  };
}
