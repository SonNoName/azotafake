import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";

const BANK_ALLOWED_TYPES = ["MCQ", "TRUE_FALSE", "SHORT_ANSWER"] as const;
type BankType = (typeof BANK_ALLOWED_TYPES)[number];

export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Vui lòng đăng nhập." }, { status: 401 });
  }
  if (user.role !== "TEACHER") {
    return NextResponse.json({ error: "Không có quyền." }, { status: 403 });
  }

  try {
    const teacherExams = await prisma.exam.findMany({
      where: { teacherId: user.userId, mode: "PARSED" },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        title: true,
        createdAt: true,
        questions: {
          where: { type: { in: [...BANK_ALLOWED_TYPES] } },
          select: { type: true },
        },
      },
    });

    const examTitleMap = new Map<string, string>();
    const examRankMap = new Map<string, number>();

    const exams = teacherExams.map((exam, idx) => {
      examTitleMap.set(exam.id, exam.title);
      examRankMap.set(exam.id, idx);
      const counts = { MCQ: 0, TRUE_FALSE: 0, SHORT_ANSWER: 0, total: 0 };
      for (const q of exam.questions) {
        if (q.type === "MCQ") counts.MCQ += 1;
        else if (q.type === "TRUE_FALSE") counts.TRUE_FALSE += 1;
        else if (q.type === "SHORT_ANSWER") counts.SHORT_ANSWER += 1;
      }
      counts.total = counts.MCQ + counts.TRUE_FALSE + counts.SHORT_ANSWER;
      return {
        id: exam.id,
        title: exam.title,
        createdAt: exam.createdAt.toISOString(),
        counts,
      };
    });

    const url = new URL(req.url);
    const rawExamIds = url.searchParams.get("examIds")?.trim() ?? "";
    const requestedExamIds = rawExamIds
      ? Array.from(
          new Set(
            rawExamIds
              .split(",")
              .map((s) => s.trim())
              .filter((id) => examTitleMap.has(id))
          )
        ).slice(0, 30)
      : [];

    if (requestedExamIds.length === 0) {
      return NextResponse.json({ exams, questions: [] });
    }

    const questionRows = await prisma.examQuestion.findMany({
      where: {
        examId: { in: requestedExamIds },
        exam: { teacherId: user.userId, mode: "PARSED" },
        type: { in: [...BANK_ALLOWED_TYPES] },
      },
      orderBy: [{ orderIndex: "asc" }],
      select: {
        id: true,
        examId: true,
        orderIndex: true,
        type: true,
        promptHtml: true,
        points: true,
        options: true,
        correctAnswer: true,
        explanationHtml: true,
      },
    });

    const sortedRows = [...questionRows].sort((a, b) => {
      const rankDiff = (examRankMap.get(a.examId) ?? 0) - (examRankMap.get(b.examId) ?? 0);
      if (rankDiff !== 0) return rankDiff;
      return a.orderIndex - b.orderIndex;
    });

    const questions = sortedRows.map((q) => ({
      id: q.id,
      sourceExamId: q.examId,
      sourceExamTitle: examTitleMap.get(q.examId) ?? "",
      orderIndex: q.orderIndex,
      type: q.type as BankType,
      promptHtml: q.promptHtml,
      points: q.points,
      options: q.options ?? null,
      correctAnswer: q.correctAnswer ?? null,
      explanationHtml: q.explanationHtml ?? null,
    }));

    return NextResponse.json({ exams, questions });
  } catch (err) {
    console.error("Question bank fetch error:", err);
    return NextResponse.json(
      { error: "Không tải được ngân hàng câu hỏi." },
      { status: 500 }
    );
  }
}
