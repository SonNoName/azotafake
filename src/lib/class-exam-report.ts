import ExcelJS from "exceljs";

export interface ClassExamReportExam {
  id: string;
  slug: string;
  title: string;
  totalPoints: number;
  isPublished: boolean;
  durationMinutes: number;
  openAt: string | null;
  closeAt: string | null;
}

export interface ClassExamReportAttemptInfo {
  examId: string;
  examTitle: string;
  examSlug: string;
  attemptId: string;
  status: "SUBMITTED" | "GRADED";
  score: number | null;
  maxPoints: number;
  attemptNumber: number;
  submittedAt: string | null;
  violationCount: number;
  wasKicked: boolean;
}

export interface ClassExamReportStudentRow {
  rosterEntryId: string;
  orderIndex: number;
  fullName: string;
  phone: string | null;
  studentId: string | null;
  isBound: boolean;
  completedCount: number;
  completedExams: ClassExamReportAttemptInfo[];
  missingExams: Array<{ examId: string; title: string; slug: string }>;
}

export interface ClassExamReportData {
  classroom: {
    id: string;
    name: string;
    grade: string | null;
    academicYear: string | null;
    classCode: string;
  };
  exams: ClassExamReportExam[];
  students: ClassExamReportStudentRow[];
}

export interface RawReportRosterEntry {
  id: string;
  orderIndex: number;
  fullName: string;
  phone: string | null;
  studentId: string | null;
}

export interface RawReportExam {
  id: string;
  slug: string;
  title: string;
  totalPoints: number;
  isPublished: boolean;
  durationMinutes: number;
  openAt: Date | null;
  closeAt: Date | null;
}

export interface RawReportAttempt {
  id: string;
  examId: string;
  rosterEntryId: string | null;
  studentId: string | null;
  status: "IN_PROGRESS" | "SUBMITTED" | "GRADED";
  attemptNumber: number;
  totalScore: number | null;
  submittedAt: Date | null;
  violationCount: number;
  logs?: Array<{ details: string | null }>;
}

function pickBestAttempt(a: RawReportAttempt, b: RawReportAttempt): RawReportAttempt {
  const scoreA = a.totalScore ?? -1;
  const scoreB = b.totalScore ?? -1;
  if (scoreB > scoreA) return b;
  if (scoreA > scoreB) return a;
  return b.attemptNumber >= a.attemptNumber ? b : a;
}

export function buildClassExamReportData(input: {
  classroom: {
    id: string;
    name: string;
    grade: string | null;
    academicYear: string | null;
    classCode: string;
  };
  rosterEntries: RawReportRosterEntry[];
  exams: RawReportExam[];
  attempts: RawReportAttempt[];
}): ClassExamReportData {
  const exams: ClassExamReportExam[] = input.exams.map((ex) => ({
    id: ex.id,
    slug: ex.slug,
    title: ex.title,
    totalPoints: ex.totalPoints,
    isPublished: ex.isPublished,
    durationMinutes: ex.durationMinutes,
    openAt: ex.openAt ? ex.openAt.toISOString() : null,
    closeAt: ex.closeAt ? ex.closeAt.toISOString() : null,
  }));

  const examMap = new Map(exams.map((e) => [e.id, e]));
  const completedAttempts = input.attempts.filter(
    (a) => a.status === "SUBMITTED" || a.status === "GRADED"
  );

  const students: ClassExamReportStudentRow[] = input.rosterEntries.map((entry) => {
    const byExam = new Map<string, RawReportAttempt>();

    for (const att of completedAttempts) {
      const matchesRoster = att.rosterEntryId === entry.id;
      const matchesStudent =
        entry.studentId !== null && att.studentId === entry.studentId;
      if (!matchesRoster && !matchesStudent) continue;

      const prev = byExam.get(att.examId);
      byExam.set(att.examId, prev ? pickBestAttempt(prev, att) : att);
    }

    const completedExams: ClassExamReportAttemptInfo[] = [];
    const missingExams: Array<{ examId: string; title: string; slug: string }> = [];

    for (const ex of exams) {
      const best = byExam.get(ex.id);
      if (best) {
        const wasKicked = Boolean(
          best.logs?.some((l) => (l.details ?? "").includes("[BỊ KICK]"))
        );
        completedExams.push({
          examId: ex.id,
          examTitle: ex.title,
          examSlug: ex.slug,
          attemptId: best.id,
          status: best.status === "GRADED" ? "GRADED" : "SUBMITTED",
          score: best.totalScore,
          maxPoints: ex.totalPoints,
          attemptNumber: best.attemptNumber,
          submittedAt: best.submittedAt ? best.submittedAt.toISOString() : null,
          violationCount: best.violationCount,
          wasKicked,
        });
      } else {
        missingExams.push({
          examId: ex.id,
          title: ex.title,
          slug: ex.slug,
        });
      }
    }

    // Also include any completed exam that might not be in examMap (defensive)
    for (const [examId, best] of byExam.entries()) {
      if (examMap.has(examId)) continue;
      const wasKicked = Boolean(
        best.logs?.some((l) => (l.details ?? "").includes("[BỊ KICK]"))
      );
      completedExams.push({
        examId,
        examTitle: examId,
        examSlug: "",
        attemptId: best.id,
        status: best.status === "GRADED" ? "GRADED" : "SUBMITTED",
        score: best.totalScore,
        maxPoints: 10,
        attemptNumber: best.attemptNumber,
        submittedAt: best.submittedAt ? best.submittedAt.toISOString() : null,
        violationCount: best.violationCount,
        wasKicked,
      });
    }

    return {
      rosterEntryId: entry.id,
      orderIndex: entry.orderIndex,
      fullName: entry.fullName,
      phone: entry.phone,
      studentId: entry.studentId,
      isBound: entry.studentId !== null,
      completedCount: completedExams.length,
      completedExams,
      missingExams,
    };
  });

  return {
    classroom: input.classroom,
    exams,
    students,
  };
}

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: "thin", color: { argb: "FFCBD5E1" } },
  left: { style: "thin", color: { argb: "FFCBD5E1" } },
  bottom: { style: "thin", color: { argb: "FFCBD5E1" } },
  right: { style: "thin", color: { argb: "FFCBD5E1" } },
};

export async function buildClassExamReportWorkbook(
  report: ClassExamReportData
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Azota School";
  wb.created = new Date();

  // Sheet 1: TongHopTheoHocSinh
  const ws1 = wb.addWorksheet("TongHopTheoHocSinh", {
    views: [{ state: "frozen", ySplit: 4 }],
  });
  ws1.columns = [
    { key: "stt", width: 8 },
    { key: "fullName", width: 28 },
    { key: "count", width: 16 },
    { key: "completed", width: 46 },
    { key: "missing", width: 38 },
  ];

  ws1.mergeCells("A1:E1");
  const t1 = ws1.getCell("A1");
  t1.value = `BÁO CÁO HỌC SINH ĐÃ LÀM ĐỀ - LỚP ${report.classroom.name.toUpperCase()}`;
  t1.font = { bold: true, size: 13, color: { argb: "FFFFFFFF" } };
  t1.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1D4ED8" } };
  t1.alignment = { vertical: "middle", horizontal: "center" };
  ws1.getRow(1).height = 30;

  ws1.mergeCells("A2:E2");
  const sub1 = ws1.getCell("A2");
  sub1.value = `Mã lớp: ${report.classroom.classCode} · Sĩ số: ${report.students.length} HS · Số đề của lớp: ${report.exams.length}`;
  sub1.font = { italic: true, size: 10, color: { argb: "FF334155" } };
  sub1.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF1F5F9" } };
  sub1.alignment = { vertical: "middle", horizontal: "left" };
  ws1.getRow(2).height = 22;

  ws1.getRow(3).height = 8;

  const h1 = ws1.getRow(4);
  h1.height = 24;
  [
    "STT",
    "Họ và tên",
    "Số đề đã làm",
    "Các đề đã làm & Điểm",
    "Các đề chưa làm",
  ].forEach((label, idx) => {
    const cell = h1.getCell(idx + 1);
    cell.value = label;
    cell.font = { bold: true, size: 11, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF2563EB" } };
    cell.border = THIN_BORDER;
    cell.alignment = {
      vertical: "middle",
      horizontal: idx === 0 || idx === 2 ? "center" : "left",
    };
  });

  report.students.forEach((student, idx) => {
    const row = ws1.getRow(5 + idx);
    const completedText =
      student.completedExams.length === 0
        ? "Chưa làm đề nào"
        : student.completedExams
            .map((e) => {
              const scoreStr = e.score !== null ? `${e.score}/${e.maxPoints}` : "Đã nộp";
              return `${e.examTitle}: ${scoreStr}${e.wasKicked ? " (Bị kick)" : ""}`;
            })
            .join("; ");
    const missingText =
      report.exams.length === 0
        ? "—"
        : student.missingExams.length === 0
          ? "Đã làm đủ"
          : student.missingExams.map((m) => m.title).join("; ");

    row.getCell(1).value = student.orderIndex || idx + 1;
    row.getCell(1).alignment = { vertical: "middle", horizontal: "center" };

    row.getCell(2).value = student.fullName;
    row.getCell(2).alignment = { vertical: "middle", horizontal: "left" };

    row.getCell(3).value = `${student.completedCount}/${report.exams.length}`;
    row.getCell(3).alignment = { vertical: "middle", horizontal: "center" };

    row.getCell(4).value = completedText;
    row.getCell(4).alignment = { vertical: "middle", horizontal: "left", wrapText: true };

    row.getCell(5).value = missingText;
    row.getCell(5).alignment = { vertical: "middle", horizontal: "left", wrapText: true };

    for (let c = 1; c <= 5; c++) {
      const cell = row.getCell(c);
      cell.border = THIN_BORDER;
      if (idx % 2 === 1) {
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFC" } };
      }
    }
  });

  // Sheet 2: MaTranDiem
  const ws2 = wb.addWorksheet("MaTranDiem", {
    views: [{ state: "frozen", ySplit: 4, xSplit: 2 }],
  });

  const totalCols2 = 3 + report.exams.length;
  const cols2: Partial<ExcelJS.Column>[] = [
    { key: "stt", width: 8 },
    { key: "fullName", width: 28 },
    ...report.exams.map((ex, i) => ({
      key: `exam_${i}`,
      width: Math.max(18, Math.min(28, ex.title.length + 4)),
    })),
    { key: "total", width: 16 },
  ];
  ws2.columns = cols2;

  ws2.mergeCells(1, 1, 1, totalCols2);
  const t2 = ws2.getCell(1, 1);
  t2.value = `MA TRẬN ĐIỂM THEO ĐỀ THI - LỚP ${report.classroom.name.toUpperCase()}`;
  t2.font = { bold: true, size: 13, color: { argb: "FFFFFFFF" } };
  t2.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1D4ED8" } };
  t2.alignment = { vertical: "middle", horizontal: "center" };
  ws2.getRow(1).height = 30;

  ws2.mergeCells(2, 1, 2, totalCols2);
  const sub2 = ws2.getCell(2, 1);
  sub2.value = `Mã lớp: ${report.classroom.classCode} · Ô ghi điểm cao nhất của học sinh hoặc "Chưa làm"`;
  sub2.font = { italic: true, size: 10, color: { argb: "FF334155" } };
  sub2.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF1F5F9" } };
  sub2.alignment = { vertical: "middle", horizontal: "left" };
  ws2.getRow(2).height = 22;

  ws2.getRow(3).height = 8;

  const h2 = ws2.getRow(4);
  h2.height = 24;
  const headers2 = [
    "STT",
    "Họ và tên",
    ...report.exams.map((e) => e.title),
    "Số đề đã làm",
  ];
  headers2.forEach((label, idx) => {
    const cell = h2.getCell(idx + 1);
    cell.value = label;
    cell.font = { bold: true, size: 11, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF2563EB" } };
    cell.border = THIN_BORDER;
    cell.alignment = {
      vertical: "middle",
      horizontal: idx === 1 ? "left" : "center",
      wrapText: true,
    };
  });

  report.students.forEach((student, idx) => {
    const row = ws2.getRow(5 + idx);
    row.height = 21;
    const completedByExam = new Map(student.completedExams.map((c) => [c.examId, c]));

    row.getCell(1).value = student.orderIndex || idx + 1;
    row.getCell(1).alignment = { vertical: "middle", horizontal: "center" };

    row.getCell(2).value = student.fullName;
    row.getCell(2).alignment = { vertical: "middle", horizontal: "left" };

    report.exams.forEach((ex, eIdx) => {
      const done = completedByExam.get(ex.id);
      const cell = row.getCell(3 + eIdx);
      if (done) {
        cell.value = done.score !== null ? done.score : "Đã nộp";
        cell.font = { bold: true, color: { argb: done.wasKicked ? "FFB91C1C" : "FF047857" } };
      } else {
        cell.value = "Chưa làm";
        cell.font = { italic: true, color: { argb: "FF64748B" } };
      }
      cell.alignment = { vertical: "middle", horizontal: "center" };
    });

    const totalCell = row.getCell(totalCols2);
    totalCell.value = student.completedCount;
    totalCell.alignment = { vertical: "middle", horizontal: "center" };

    for (let c = 1; c <= totalCols2; c++) {
      const cell = row.getCell(c);
      cell.border = THIN_BORDER;
      if (idx % 2 === 1) {
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFC" } };
      }
    }
  });

  const out = await wb.xlsx.writeBuffer();
  return Buffer.isBuffer(out) ? out : Buffer.from(out);
}
