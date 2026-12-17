import ExcelJS from "exceljs";
import type { QuestionType } from "@/lib/types/exam";

export interface AnalyticsAnswerInput {
  questionId: string;
  answerData?: unknown;
  isCorrect?: boolean | null;
  pointsEarned?: number | null;
  teacherFeedback?: string | null;
}

export interface AnalyticsLogInput {
  id?: string;
  eventType: string;
  durationSeconds?: number | null;
  details?: string | null;
  snapshotKey?: string | null;
  createdAt?: Date | string;
}

export interface AnalyticsAttemptInput {
  id: string;
  status?: string;
  examCode?: string;
  attemptNumber?: number;
  startedAt?: Date | string;
  submittedAt?: Date | string | null;
  autoScore?: number | null;
  manualScore?: number | null;
  totalScore?: number | null;
  violationCount?: number;
  guestName?: string | null;
  studentId?: string | null;
  rosterEntryId?: string | null;
  student?: { fullName: string; email?: string | null } | null;
  rosterEntry?: {
    fullName: string;
    orderIndex?: number;
    classroom?: { name: string } | null;
  } | null;
  answers?: AnalyticsAnswerInput[];
  logs?: AnalyticsLogInput[];
}

export interface AnalyticsQuestionInput {
  id: string;
  orderIndex: number;
  type: QuestionType | string;
  promptHtml?: string;
  points: number;
}

export interface ScoreHistogramBucket {
  index: number;
  label: string;
  min: number;
  max: number;
  count: number;
  percentage: number;
}

export interface QuestionAccuracyStat {
  questionId: string;
  orderIndex: number;
  type: QuestionType | string;
  points: number;
  attemptCount: number;
  totalResponses: number;
  correctCount: number;
  partialCount: number;
  wrongCount: number;
  unansweredCount: number;
  pendingManualCount: number;
  accuracyRate: number;
  avgPointsEarned: number;
}

export interface ExamAnalyticsSummary {
  totalAttempts: number;
  completedAttempts: number;
  inProgressAttempts: number;
  scaleMax: number;
  minScore: number;
  maxScore: number;
  avgScore: number;
  medianScore: number;
  histogram: ScoreHistogramBucket[];
  questionStats: QuestionAccuracyStat[];
}

export interface ExportExamInput {
  id?: string;
  title: string;
  totalPoints?: number;
  questions?: AnalyticsQuestionInput[];
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function formatNum(n: number): string {
  return Number.isInteger(n) ? String(n) : String(round2(n));
}

function isAnswerNonEmpty(answerData: unknown): boolean {
  if (answerData === null || answerData === undefined) return false;
  if (typeof answerData === "string") return answerData.trim().length > 0;
  if (Array.isArray(answerData)) return answerData.length > 0;
  if (typeof answerData === "object") {
    const rec = answerData as Record<string, unknown>;
    if ("text" in rec || "files" in rec) {
      const hasText = typeof rec.text === "string" && rec.text.trim().length > 0;
      const hasFiles = Array.isArray(rec.files) && rec.files.length > 0;
      return hasText || hasFiles;
    }
    return Object.keys(rec).length > 0;
  }
  return true;
}

function resolveAttemptScore(attempt: AnalyticsAttemptInput): number | null {
  if (attempt.status === "IN_PROGRESS") return null;
  if (typeof attempt.totalScore === "number" && Number.isFinite(attempt.totalScore)) {
    return attempt.totalScore;
  }
  if (typeof attempt.autoScore === "number" && Number.isFinite(attempt.autoScore)) {
    return attempt.autoScore + (attempt.manualScore ?? 0);
  }
  return null;
}

export function resolveStudentDisplayName(attempt: AnalyticsAttemptInput): string {
  return (
    attempt.rosterEntry?.fullName ||
    attempt.student?.fullName ||
    attempt.guestName ||
    "Học sinh tự do"
  );
}

function getNormalizedFreeGuestName(att: AnalyticsAttemptInput): string | null {
  const isGuestOnly =
    !att.student && !att.rosterEntry && !att.studentId && !att.rosterEntryId;
  if (!isGuestOnly) return null;
  const norm = (att.guestName ?? "").trim().replace(/\s+/g, " ").toLowerCase();
  return norm || null;
}

export function deduplicateLatestGuestAttempts<T extends AnalyticsAttemptInput>(
  attempts: T[]
): T[] {
  const isCompleted = (att: AnalyticsAttemptInput) =>
    att.status !== undefined && att.status !== "IN_PROGRESS";

  const timestampOf = (att: AnalyticsAttemptInput) => {
    const raw = att.submittedAt ?? att.startedAt;
    if (!raw) return 0;
    const ms = raw instanceof Date ? raw.getTime() : Date.parse(String(raw));
    return Number.isFinite(ms) ? ms : 0;
  };

  const isBetterGuestAttempt = (candidate: T, current: T): boolean => {
    const candDone = isCompleted(candidate);
    const currDone = isCompleted(current);
    if (candDone !== currDone) return candDone;
    const candTime = timestampOf(candidate);
    const currTime = timestampOf(current);
    if (candTime !== currTime) return candTime > currTime;
    return (candidate.attemptNumber ?? 0) > (current.attemptNumber ?? 0);
  };

  const bestByGuestName = new Map<string, T>();
  for (const att of attempts) {
    const normGuestName = getNormalizedFreeGuestName(att);
    if (!normGuestName) continue;

    const existing = bestByGuestName.get(normGuestName);
    if (!existing || isBetterGuestAttempt(att, existing)) {
      bestByGuestName.set(normGuestName, att);
    }
  }

  const bestGuestIds = new Set(Array.from(bestByGuestName.values(), (a) => a.id));
  return attempts.filter((att) => {
    const normGuestName = getNormalizedFreeGuestName(att);
    return !normGuestName || bestGuestIds.has(att.id);
  });
}

export function computeExamAnalytics(
  rawAttempts: AnalyticsAttemptInput[],
  questions: AnalyticsQuestionInput[],
  opts?: { maxScale?: number }
): ExamAnalyticsSummary {
  const attempts = deduplicateLatestGuestAttempts(rawAttempts);
  const totalAttempts = attempts.length;
  const inProgressAttempts = attempts.filter((a) => a.status === "IN_PROGRESS").length;
  const completedList = attempts.filter((a) => a.status !== "IN_PROGRESS");
  const completedAttempts = completedList.length;

  const scores: number[] = [];
  for (const att of completedList) {
    const s = resolveAttemptScore(att);
    if (s !== null) scores.push(s);
  }
  scores.sort((a, b) => a - b);

  const sumQuestionPoints = questions.reduce((acc, q) => acc + (q.points || 0), 0);
  const maxObserved = scores.length > 0 ? scores[scores.length - 1] : 0;

  let scaleMax = 10;
  if (opts?.maxScale && opts.maxScale > 0) {
    scaleMax = opts.maxScale;
  } else if (sumQuestionPoints > 10 || maxObserved > 10) {
    scaleMax = Math.max(sumQuestionPoints, Math.ceil(maxObserved), 10);
  }

  const bucketCount = 10;
  const step = scaleMax / bucketCount;
  const bucketCounts = new Array<number>(bucketCount).fill(0);

  for (const score of scores) {
    const clamped = Math.max(0, Math.min(scaleMax, score));
    let idx = Math.floor(clamped / step);
    if (idx >= bucketCount) idx = bucketCount - 1;
    if (idx < 0) idx = 0;
    bucketCounts[idx] += 1;
  }

  const histogram: ScoreHistogramBucket[] = bucketCounts.map((count, i) => {
    const min = round2(i * step);
    const max = round2((i + 1) * step);
    const label =
      i === bucketCount - 1
        ? `[${formatNum(min)} - ${formatNum(max)}]`
        : `[${formatNum(min)} - ${formatNum(max)})`;
    return {
      index: i,
      label,
      min,
      max,
      count,
      percentage: scores.length > 0 ? round2((count / scores.length) * 100) : 0,
    };
  });

  const minScore = scores.length > 0 ? round2(scores[0]) : 0;
  const maxScore = scores.length > 0 ? round2(scores[scores.length - 1]) : 0;
  const avgScore =
    scores.length > 0
      ? round2(scores.reduce((sum, s) => sum + s, 0) / scores.length)
      : 0;
  let medianScore = 0;
  if (scores.length > 0) {
    const mid = Math.floor(scores.length / 2);
    medianScore =
      scores.length % 2 === 1
        ? round2(scores[mid])
        : round2((scores[mid - 1] + scores[mid]) / 2);
  }

  const sortedQuestions = [...questions].sort((a, b) => a.orderIndex - b.orderIndex);

  const questionStats: QuestionAccuracyStat[] = sortedQuestions.map((q) => {
    let totalResponses = 0;
    let correctCount = 0;
    let partialCount = 0;
    let wrongCount = 0;
    let unansweredCount = 0;
    let pendingManualCount = 0;
    let sumPointsEarned = 0;

    for (const att of completedList) {
      const ans = att.answers?.find((a) => a.questionId === q.id);
      const answered = ans ? isAnswerNonEmpty(ans.answerData) : false;

      if (!ans || !answered) {
        unansweredCount += 1;
        continue;
      }

      totalResponses += 1;
      const earned = typeof ans.pointsEarned === "number" ? ans.pointsEarned : null;
      if (earned !== null) {
        sumPointsEarned += earned;
      }

      if (q.type === "ESSAY" && earned === null && ans.isCorrect == null) {
        pendingManualCount += 1;
      } else if (
        ans.isCorrect === true ||
        (earned !== null && q.points > 0 && earned >= q.points - 1e-6)
      ) {
        correctCount += 1;
      } else if (earned !== null && earned > 0 && earned < q.points - 1e-6) {
        partialCount += 1;
      } else {
        wrongCount += 1;
      }
    }

    return {
      questionId: q.id,
      orderIndex: q.orderIndex,
      type: q.type,
      points: q.points,
      attemptCount: completedAttempts,
      totalResponses,
      correctCount,
      partialCount,
      wrongCount,
      unansweredCount,
      pendingManualCount,
      accuracyRate:
        completedAttempts > 0 ? round2((correctCount / completedAttempts) * 100) : 0,
      avgPointsEarned:
        completedAttempts > 0 ? round2(sumPointsEarned / completedAttempts) : 0,
    };
  });

  return {
    totalAttempts,
    completedAttempts,
    inProgressAttempts,
    scaleMax,
    minScore,
    maxScore,
    avgScore,
    medianScore,
    histogram,
    questionStats,
  };
}

const EVENT_TYPE_LABELS: Record<string, string> = {
  FULLSCREEN_EXIT: "Thoát toàn màn hình",
  TAB_SWITCH: "Chuyển tab trình duyệt",
  WINDOW_BLUR: "Rời cửa sổ làm bài",
  COPY_ATTEMPT: "Sao chép/Chụp màn hình",
  SCREENSHOT_ATTEMPT: "Chụp ảnh màn hình / In đề",
  WEBCAM_SNAPSHOT: "Ảnh chụp Webcam định kỳ",
};

const QUESTION_TYPE_LABELS: Record<string, string> = {
  MCQ: "Trắc nghiệm",
  TRUE_FALSE: "Đúng / Sai",
  SHORT_ANSWER: "Trả lời ngắn",
  ESSAY: "Tự luận",
};

const STATUS_LABELS: Record<string, string> = {
  IN_PROGRESS: "Đang làm bài",
  SUBMITTED: "Chờ chấm tự luận",
  GRADED: "Đã chấm điểm",
};

function formatDateVi(d?: Date | string | null): string {
  if (!d) return "";
  const dt = d instanceof Date ? d : new Date(d);
  if (Number.isNaN(dt.getTime())) return "";
  return dt.toISOString().replace("T", " ").slice(0, 19);
}

interface SheetColumnDef {
  header: string;
  width: number;
  align?: "left" | "center" | "right";
}

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: "thin", color: { argb: "FFD1D5DB" } },
  left: { style: "thin", color: { argb: "FFD1D5DB" } },
  bottom: { style: "thin", color: { argb: "FFD1D5DB" } },
  right: { style: "thin", color: { argb: "FFD1D5DB" } },
};

function appendFormattedSheet(
  wb: ExcelJS.Workbook,
  sheetName: string,
  titleText: string,
  subtitleText: string,
  columns: SheetColumnDef[],
  rows: Array<Array<string | number>>,
  footerRow?: Array<string | number>
) {
  const ws = wb.addWorksheet(sheetName, {
    views: [{ state: "frozen", ySplit: 4 }],
  });

  const colCount = columns.length;
  columns.forEach((col, i) => {
    ws.getColumn(i + 1).width = col.width;
  });

  // Row 1: Merged Title Banner
  ws.mergeCells(1, 1, 1, colCount);
  const titleCell = ws.getCell(1, 1);
  titleCell.value = titleText;
  titleCell.font = { bold: true, size: 13, color: { argb: "FFFFFFFF" } };
  titleCell.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF1D4ED8" },
  };
  titleCell.alignment = { horizontal: "center", vertical: "middle" };
  ws.getRow(1).height = 30;

  // Row 2: Merged Metadata Subtitle
  ws.mergeCells(2, 1, 2, colCount);
  const subCell = ws.getCell(2, 1);
  subCell.value = subtitleText;
  subCell.font = { italic: true, size: 10, color: { argb: "FF1E293B" } };
  subCell.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FFEFF6FF" },
  };
  subCell.alignment = { horizontal: "center", vertical: "middle" };
  ws.getRow(2).height = 22;

  // Row 3: Spacer
  ws.getRow(3).height = 8;

  // Row 4: Styled Header Row
  const headerRow = ws.getRow(4);
  headerRow.height = 26;
  columns.forEach((col, i) => {
    const cell = headerRow.getCell(i + 1);
    cell.value = col.header;
    cell.font = { bold: true, size: 10, color: { argb: "FFFFFFFF" } };
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF1E40AF" },
    };
    cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    cell.border = THIN_BORDER;
  });

  // Rows 5..N: Data rows
  rows.forEach((vals, rIdx) => {
    const row = ws.getRow(5 + rIdx);
    row.height = 20;
    const isEven = rIdx % 2 === 1;
    vals.forEach((val, cIdx) => {
      const cell = row.getCell(cIdx + 1);
      cell.value = val;
      cell.font = { size: 10, color: { argb: "FF0F172A" } };
      if (isEven) {
        cell.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: "FFF8FAFC" },
        };
      }
      cell.alignment = {
        horizontal: columns[cIdx]?.align ?? "left",
        vertical: "middle",
      };
      cell.border = THIN_BORDER;
    });
  });

  // Summary Footer Row
  if (footerRow) {
    const footerIdx = 5 + rows.length;
    const fRow = ws.getRow(footerIdx);
    fRow.height = 22;
    footerRow.forEach((val, cIdx) => {
      const cell = fRow.getCell(cIdx + 1);
      cell.value = val;
      cell.font = { bold: true, size: 10, color: { argb: "FF1E293B" } };
      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FFE2E8F0" },
      };
      cell.alignment = {
        horizontal: columns[cIdx]?.align ?? "left",
        vertical: "middle",
      };
      cell.border = THIN_BORDER;
    });
  }
}

export async function buildExamExportWorkbook(
  exam: ExportExamInput,
  rawAttempts: AnalyticsAttemptInput[]
): Promise<Buffer> {
  const attempts = deduplicateLatestGuestAttempts(rawAttempts);
  const questions = exam.questions ?? [];
  const summary = computeExamAnalytics(attempts, questions, {
    maxScale: exam.totalPoints ?? undefined,
  });

  const subtitle = `Số lượt nộp: ${summary.completedAttempts}/${summary.totalAttempts} | Điểm TB: ${summary.avgScore} | Trung vị: ${summary.medianScore} | Cao nhất: ${summary.maxScore} | Thấp nhất: ${summary.minScore}`;
  const wb = new ExcelJS.Workbook();
  wb.creator = "Azuta";
  wb.created = new Date();

  // Sheet 1: Bảng điểm
  const sheet1Cols: SheetColumnDef[] = [
    { header: "STT", width: 7, align: "center" },
    { header: "Họ và tên", width: 26, align: "left" },
    { header: "Lớp", width: 16, align: "center" },
    { header: "Mã đề", width: 10, align: "center" },
    { header: "Lần thi", width: 10, align: "center" },
    { header: "Trạng thái", width: 20, align: "center" },
    { header: "Điểm tự động", width: 14, align: "center" },
    { header: "Điểm tự luận", width: 14, align: "center" },
    { header: "Tổng điểm", width: 13, align: "center" },
    { header: "Số lần vi phạm", width: 15, align: "center" },
    { header: "Bắt đầu", width: 20, align: "center" },
    { header: "Nộp bài", width: 20, align: "center" },
    { header: "Thời gian làm (phút)", width: 18, align: "center" },
  ];

  const scoreRows = attempts.map((att, index) => {
    const startedMs = att.startedAt ? new Date(att.startedAt).getTime() : NaN;
    const submittedMs = att.submittedAt ? new Date(att.submittedAt).getTime() : NaN;
    const durationMin =
      Number.isFinite(startedMs) && Number.isFinite(submittedMs) && submittedMs >= startedMs
        ? round2((submittedMs - startedMs) / 60_000)
        : "";
    const total = resolveAttemptScore(att);
    const kicked = (att.logs ?? []).some(
      (l) => typeof l.details === "string" && l.details.includes("[BỊ KICK]")
    );
    const baseStatus = STATUS_LABELS[att.status || "GRADED"] || att.status || "";

    return [
      index + 1,
      resolveStudentDisplayName(att),
      att.rosterEntry?.classroom?.name || "",
      att.examCode || "101",
      att.attemptNumber ?? 1,
      kicked ? `${baseStatus} (Bị kick do vi phạm)` : baseStatus,
      att.autoScore != null ? round2(att.autoScore) : "",
      att.manualScore != null ? round2(att.manualScore) : "",
      total != null ? round2(total) : "",
      att.violationCount ?? 0,
      formatDateVi(att.startedAt),
      formatDateVi(att.submittedAt),
      durationMin,
    ];
  });

  const totalViolations = attempts.reduce((s, a) => s + (a.violationCount ?? 0), 0);
  const scoreFooter: Array<string | number> = [
    "",
    `Tổng cộng: ${attempts.length} lượt`,
    "",
    "",
    "",
    `Đã nộp: ${summary.completedAttempts}`,
    "",
    "",
    summary.avgScore,
    totalViolations,
    "",
    "",
    "",
  ];

  appendFormattedSheet(
    wb,
    "Bảng điểm",
    `BÁO CÁO KẾT QUẢ BÀI THI: ${exam.title}`,
    subtitle,
    sheet1Cols,
    scoreRows,
    scoreFooter
  );

  // Sheet 2: Chi tiết câu hỏi
  const sheet2Cols: SheetColumnDef[] = [
    { header: "Câu", width: 10, align: "center" },
    { header: "Dạng câu hỏi", width: 18, align: "center" },
    { header: "Điểm tối đa", width: 13, align: "center" },
    { header: "Số bài đã nộp", width: 15, align: "center" },
    { header: "Số lượt trả lời", width: 15, align: "center" },
    { header: "Đúng hoàn toàn", width: 15, align: "center" },
    { header: "Đúng một phần", width: 15, align: "center" },
    { header: "Sai", width: 10, align: "center" },
    { header: "Bỏ trống", width: 11, align: "center" },
    { header: "Chờ chấm", width: 11, align: "center" },
    { header: "Tỷ lệ đúng (%)", width: 16, align: "center" },
    { header: "Điểm trung bình", width: 16, align: "center" },
  ];

  const questionRows = summary.questionStats.map((qs, idx) => [
    `Câu ${idx + 1}`,
    QUESTION_TYPE_LABELS[qs.type] || qs.type,
    qs.points,
    qs.attemptCount,
    qs.totalResponses,
    qs.correctCount,
    qs.partialCount,
    qs.wrongCount,
    qs.unansweredCount,
    qs.pendingManualCount,
    qs.accuracyRate,
    qs.avgPointsEarned,
  ]);

  const totalQuestionPoints = round2(
    summary.questionStats.reduce((s, q) => s + q.points, 0)
  );
  const avgAccuracy =
    summary.questionStats.length > 0
      ? round2(
          summary.questionStats.reduce((s, q) => s + q.accuracyRate, 0) /
            summary.questionStats.length
        )
      : 0;
  const questionFooter: Array<string | number> = [
    "Tổng/TB",
    `${summary.questionStats.length} câu`,
    totalQuestionPoints,
    summary.completedAttempts,
    "",
    "",
    "",
    "",
    "",
    "",
    avgAccuracy,
    "",
  ];

  appendFormattedSheet(
    wb,
    "Chi tiết câu hỏi",
    `THỐNG KÊ CÂU HỎI: ${exam.title}`,
    subtitle,
    sheet2Cols,
    questionRows,
    questionFooter
  );

  // Sheet 3: Lịch sử giám sát
  const sheet3Cols: SheetColumnDef[] = [
    { header: "STT", width: 7, align: "center" },
    { header: "Họ và tên", width: 26, align: "left" },
    { header: "Mã đề", width: 10, align: "center" },
    { header: "Loại sự kiện", width: 26, align: "left" },
    { header: "Thời gian rời (giây)", width: 20, align: "center" },
    { header: "Chi tiết", width: 36, align: "left" },
    { header: "Tệp ảnh chụp", width: 28, align: "left" },
    { header: "Thời điểm ghi nhận", width: 22, align: "center" },
  ];

  const supervisionRows: Array<Array<string | number>> = [];
  for (const att of attempts) {
    const studentName = resolveStudentDisplayName(att);
    for (const log of att.logs ?? []) {
      supervisionRows.push([
        supervisionRows.length + 1,
        studentName,
        att.examCode || "101",
        EVENT_TYPE_LABELS[log.eventType] || log.eventType,
        log.durationSeconds ?? 0,
        log.details || "",
        log.snapshotKey || "",
        formatDateVi(log.createdAt),
      ]);
    }
  }

  const supervisionFooter: Array<string | number> = [
    "",
    `Tổng sự kiện ghi nhận: ${supervisionRows.length}`,
    "",
    "",
    "",
    "",
    "",
    "",
  ];

  appendFormattedSheet(
    wb,
    "Lịch sử giám sát",
    `NHẬT KÝ GIÁM SÁT THI: ${exam.title}`,
    subtitle,
    sheet3Cols,
    supervisionRows,
    supervisionFooter
  );

  const out = await wb.xlsx.writeBuffer();
  return Buffer.isBuffer(out) ? out : Buffer.from(out);
}
