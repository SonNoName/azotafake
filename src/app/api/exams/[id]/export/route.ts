import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { finalizeExpiredAttempts } from "@/lib/attempt-finalize";
import { prisma } from "@/lib/db";
import {
  buildExamExportWorkbook,
  deduplicateLatestGuestAttempts,
} from "@/lib/analytics";
import { resolveExamMaxPoints } from "@/lib/exam-visibility";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSessionUser();
  if (!session || session.role !== "TEACHER") {
    return NextResponse.json({ error: "Không có quyền." }, { status: 403 });
  }

  const { id } = await context.params;
  await finalizeExpiredAttempts({ examId: id });

  const exam = await prisma.exam.findFirst({
    where: { id, teacherId: session.userId },
    include: {
      questions: { orderBy: { orderIndex: "asc" } },
      attempts: {
        orderBy: [{ submittedAt: "desc" }, { startedAt: "desc" }],
        include: {
          student: { select: { fullName: true, email: true } },
          rosterEntry: {
            select: {
              fullName: true,
              orderIndex: true,
              classroom: { select: { name: true } },
            },
          },
          answers: true,
          logs: { orderBy: { createdAt: "asc" }, take: 50 },
        },
      },
    },
  });

  if (!exam) {
    return NextResponse.json({ error: "Không tìm thấy đề thi." }, { status: 404 });
  }

  const totalPoints = resolveExamMaxPoints(exam);
  const dedupedAttempts = deduplicateLatestGuestAttempts(exam.attempts);

  const buffer = await buildExamExportWorkbook(
    {
      id: exam.id,
      title: exam.title,
      totalPoints,
      questions: exam.questions,
    },
    dedupedAttempts
  );

  const safeSlug = exam.slug.replace(/[^a-zA-Z0-9_-]/g, "") || "ket-qua-thi";
  const fileName = `${safeSlug}-ket-qua.xlsx`;

  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${fileName}"`,
      "Cache-Control": "no-store",
    },
  });
}
