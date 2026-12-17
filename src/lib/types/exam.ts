export type QuestionType = "MCQ" | "TRUE_FALSE" | "SHORT_ANSWER" | "ESSAY";

export type TrueFalseScoringMode = "GRADUATED" | "EQUAL" | "CUSTOM";

export interface TypeScoringRule {
  mode: "POINTS_PER_QUESTION" | "TOTAL_FOR_TYPE";
  value: number;
}

export interface ExamScoringConfig {
  byType?: Partial<Record<QuestionType, TypeScoringRule>>;
  trueFalseMode?: TrueFalseScoringMode;
  /** Exact points earned when k sub-items (1..N) are correct in CUSTOM mode */
  customTrueFalseSteps?: Record<number, number>;
  /** Optional target scale normalization (e.g. 10), null = raw sum */
  targetScale?: number | null;
}

export interface McqOptionItem {
  key: string; // "A".."H"
  html: string;
  locked?: boolean; // #A. prevents option shuffling
}

export interface TrueFalseSubItem {
  key: string; // "a".."h"
  html: string;
  isTrue: boolean;
}

export type QuestionOptions = McqOptionItem[] | TrueFalseSubItem[];

export type CorrectAnswerData =
  | string // MCQ: "A"
  | Record<string, boolean> // TRUE_FALSE: { a: true, b: false, ... }
  | string[]; // SHORT_ANSWER: ["-1.25", "-5/4"]

export interface ParsedQuestion {
  tempId: string;
  sectionTempId?: string | null;
  orderIndex: number;
  type: QuestionType;
  promptHtml: string;
  points: number;
  options: QuestionOptions | null;
  correctAnswer: CorrectAnswerData | null;
  explanationHtml: string | null;
}

export interface ParsedSection {
  tempId: string;
  title: string;
  passageHtml: string | null;
  keepTogether: boolean;
  orderIndex: number;
}

export interface ParsedExamResult {
  sections: ParsedSection[];
  questions: ParsedQuestion[];
  warnings: string[];
}

export interface GradedQuestionResult {
  questionId: string;
  type: QuestionType;
  isCorrect: boolean | null; // null for ESSAY pending manual grading
  pointsEarned: number | null; // null for ESSAY pending manual grading
  maxPoints: number;
}

export interface GradedAttemptResult {
  questionResults: GradedQuestionResult[];
  autoScore: number;
  maxAutoScore: number;
  hasPendingEssay: boolean;
}
