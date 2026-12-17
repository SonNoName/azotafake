import type { McqOptionItem, QuestionType } from "@/lib/types/exam";

function hashSeed(seed: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function createPrng(seedNum: number): () => number {
  let a = seedNum >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function fisherYates<T>(items: T[], rng: () => number): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function buildAttemptOrder(
  sections: Array<{ id: string; orderIndex: number; keepTogether: boolean }>,
  questions: Array<{
    id: string;
    sectionId: string | null;
    orderIndex: number;
    type: QuestionType;
    options?: unknown;
  }>,
  shuffleQuestions: boolean,
  shuffleOptions: boolean,
  seed?: string
): {
  questionOrder: string[];
  optionOrder: Record<string, string[]>;
  examCode: string;
} {
  const effectiveSeed =
    seed ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const seedHash = hashSeed(effectiveSeed);
  const rng = createPrng(seedHash);

  const sortedSections = [...sections].sort(
    (a, b) => a.orderIndex - b.orderIndex
  );
  const sectionMap = new Map(sortedSections.map((s) => [s.id, s]));
  const sortedQuestions = [...questions].sort(
    (a, b) => a.orderIndex - b.orderIndex
  );

  let questionOrder: string[];
  if (!shuffleQuestions) {
    questionOrder = sortedQuestions.map((q) => q.id);
  } else {
    // Build atomic blocks: each keepTogether section forms one contiguous block;
    // questions in keepTogether=false sections or without sectionId form 1-question blocks.
    const blocks: string[][] = [];
    const emittedSections = new Set<string>();
    const questionsByKeepSection = new Map<string, string[]>();

    for (const q of sortedQuestions) {
      if (q.sectionId) {
        const sec = sectionMap.get(q.sectionId);
        if (sec?.keepTogether) {
          const list = questionsByKeepSection.get(sec.id) ?? [];
          list.push(q.id);
          questionsByKeepSection.set(sec.id, list);
        }
      }
    }

    for (const q of sortedQuestions) {
      if (q.sectionId) {
        const sec = sectionMap.get(q.sectionId);
        if (sec?.keepTogether) {
          if (!emittedSections.has(sec.id)) {
            emittedSections.add(sec.id);
            blocks.push(questionsByKeepSection.get(sec.id) ?? [q.id]);
          }
          continue;
        }
      }
      blocks.push([q.id]);
    }

    const shuffledBlocks = fisherYates(blocks, rng);
    questionOrder = shuffledBlocks.flat();
  }

  const optionOrder: Record<string, string[]> = {};
  for (const q of sortedQuestions) {
    if (!Array.isArray(q.options)) continue;

    if (q.type === "MCQ") {
      const opts = q.options as McqOptionItem[];
      if (!shuffleOptions) {
        optionOrder[q.id] = opts.map((o) => o.key);
      } else {
        const unlockedKeys = opts.filter((o) => !o.locked).map((o) => o.key);
        const shuffledUnlocked = fisherYates(unlockedKeys, rng);
        let uIdx = 0;
        optionOrder[q.id] = opts.map((o) =>
          o.locked ? o.key : shuffledUnlocked[uIdx++]
        );
      }
    } else {
      // TRUE_FALSE sub-items (a, b, c, d...) stay in canonical order
      optionOrder[q.id] = (q.options as Array<{ key: string }>).map(
        (o) => o.key
      );
    }
  }

  const examCode =
    shuffleQuestions || shuffleOptions
      ? String(101 + (seedHash % 899))
      : "101";

  return { questionOrder, optionOrder, examCode };
}
