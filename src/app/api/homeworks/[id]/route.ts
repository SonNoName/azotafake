import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { sanitizeStorageKey, validateUploadFile } from "@/lib/storage";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Chưa đăng nhập." }, { status: 401 });
  }
  if (session.role !== "TEACHER") {
    return NextResponse.json(
      { error: "Chỉ giáo viên mới có quyền truy cập." },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const homework = await prisma.homework.findUnique({
    where: { id },
    include: {
      folder: { select: { id: true, name: true } },
      classes: {
        include: {
          classroom: {
            select: {
              id: true,
              name: true,
              classCode: true,
              _count: { select: { rosterEntries: true } },
            },
          },
        },
      },
      attachments: { orderBy: { orderIndex: "asc" } },
      _count: { select: { submissions: true } },
    },
  });

  if (!homework) {
    return NextResponse.json(
      { error: "Không tìm thấy bài tập." },
      { status: 404 }
    );
  }
  if (homework.teacherId !== session.userId) {
    return NextResponse.json(
      { error: "Bạn không có quyền truy cập bài tập này." },
      { status: 403 }
    );
  }

  return NextResponse.json({ homework });
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Chưa đăng nhập." }, { status: 401 });
  }
  if (session.role !== "TEACHER") {
    return NextResponse.json(
      { error: "Chỉ giáo viên mới có quyền chỉnh sửa." },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const existing = await prisma.homework.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json(
      { error: "Không tìm thấy bài tập." },
      { status: 404 }
    );
  }
  if (existing.teacherId !== session.userId) {
    return NextResponse.json(
      { error: "Bạn không có quyền chỉnh sửa bài tập này." },
      { status: 403 }
    );
  }

  try {
    let body: Record<string, unknown>;
    try {
      const parsed = await req.json();
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        return NextResponse.json(
          { error: "Dữ liệu gửi lên không hợp lệ." },
          { status: 400 }
        );
      }
      body = parsed as Record<string, unknown>;
    } catch {
      return NextResponse.json(
        { error: "Dữ liệu gửi lên không hợp lệ." },
        { status: 400 }
      );
    }

    const updateData: Record<string, unknown> = {};

    if (body.title !== undefined) {
      if (typeof body.title !== "string") {
        return NextResponse.json(
          { error: "Tiêu đề không hợp lệ." },
          { status: 400 }
        );
      }
      const trimmed = body.title.trim();
      if (!trimmed) {
        return NextResponse.json(
          { error: "Tiêu đề không được để trống." },
          { status: 400 }
        );
      }
      updateData.title = trimmed;
    }

    if (body.description !== undefined) {
      updateData.description =
        typeof body.description === "string" && body.description.trim()
          ? body.description.trim()
          : null;
    }

    if (body.folderId !== undefined) {
      if (!body.folderId) {
        updateData.folderId = null;
      } else {
        const folder = await prisma.folder.findFirst({
          where: {
            id: String(body.folderId),
            teacherId: session.userId,
            type: "HOMEWORK",
          },
        });
        if (!folder) {
          return NextResponse.json(
            { error: "Thư mục không hợp lệ." },
            { status: 400 }
          );
        }
        updateData.folderId = folder.id;
      }
    }

    if (body.deadline !== undefined) {
      if (!body.deadline) {
        updateData.deadline = null;
      } else {
        if (typeof body.deadline !== "string" && !(body.deadline instanceof Date)) {
          return NextResponse.json(
            { error: "Hạn nộp bài không hợp lệ." },
            { status: 400 }
          );
        }
        const parsed = new Date(body.deadline);
        if (Number.isNaN(parsed.getTime())) {
          return NextResponse.json(
            { error: "Hạn nộp bài không hợp lệ." },
            { status: 400 }
          );
        }
        updateData.deadline = parsed;
      }
    }

    if (typeof body.allowLateSubmission === "boolean") {
      updateData.allowLateSubmission = body.allowLateSubmission;
    }
    if (typeof body.requireLogin === "boolean") {
      updateData.requireLogin = body.requireLogin;
    }
    if (body.maxScore !== undefined) {
      if (
        typeof body.maxScore === "boolean" ||
        body.maxScore === null ||
        body.maxScore === ""
      ) {
        return NextResponse.json(
          { error: "Thang điểm phải lớn hơn 0 và không vượt quá 1000." },
          { status: 400 }
        );
      }
      const num = Number(body.maxScore);
      if (!Number.isFinite(num) || num <= 0 || num > 1000) {
        return NextResponse.json(
          { error: "Thang điểm phải lớn hơn 0 và không vượt quá 1000." },
          { status: 400 }
        );
      }
      updateData.maxScore = num;
    }

    let nextClassIds: string[] | null = null;
    if (Array.isArray(body.classIds)) {
      nextClassIds = Array.from(
        new Set(
          body.classIds
            .filter((cid: unknown): cid is string => typeof cid === "string")
            .map((cid) => cid.trim())
            .filter((cid) => cid.length > 0)
        )
      );
      if (nextClassIds.length > 0) {
        const owned = await prisma.classroom.findMany({
          where: { id: { in: nextClassIds }, teacherId: session.userId },
          select: { id: true },
        });
        const ownedIds = new Set(owned.map((c) => c.id));
        if (!nextClassIds.every((cid) => ownedIds.has(cid))) {
          return NextResponse.json(
            { error: "Lớp học không hợp lệ." },
            { status: 403 }
          );
        }
      }
    }

    let nextAttachments: Array<{
      fileName: string;
      mimeType: string;
      sizeBytes: number;
      storageKey: string;
      orderIndex: number;
    }> | null = null;

    if (Array.isArray(body.attachments)) {
      if (body.attachments.length > 20) {
        return NextResponse.json(
          { error: "Chỉ được đính kèm tối đa 20 tệp cho mỗi bài tập." },
          { status: 400 }
        );
      }
      nextAttachments = [];
      for (let i = 0; i < body.attachments.length; i++) {
        const att = body.attachments[i] as Record<string, unknown> | null;
        if (!att || typeof att !== "object") {
          return NextResponse.json(
            { error: "Thông tin tệp đính kèm không hợp lệ." },
            { status: 400 }
          );
        }
        const sizeBytes = Number(att.sizeBytes);
        if (!Number.isFinite(sizeBytes) || !Number.isInteger(sizeBytes) || sizeBytes <= 0) {
          return NextResponse.json(
            { error: "Dung lượng tệp đính kèm không hợp lệ." },
            { status: 400 }
          );
        }
        const check = validateUploadFile(
          String(att.fileName || ""),
          String(att.mimeType || ""),
          sizeBytes
        );
        if (!check.ok) {
          return NextResponse.json({ error: check.error }, { status: 400 });
        }
        nextAttachments.push({
          fileName: String(att.fileName),
          mimeType: String(att.mimeType || "application/octet-stream"),
          sizeBytes,
          storageKey: sanitizeStorageKey(String(att.storageKey || "")),
          orderIndex: i,
        });
      }
    }

    const homework = await prisma.$transaction(async (tx) => {
      if (nextClassIds !== null) {
        await tx.homeworkClass.deleteMany({ where: { homeworkId: id } });
        if (nextClassIds.length > 0) {
          await tx.homeworkClass.createMany({
            data: nextClassIds.map((classId) => ({ homeworkId: id, classId })),
          });
        }
      }

      if (nextAttachments !== null) {
        await tx.homeworkAttachment.deleteMany({ where: { homeworkId: id } });
        if (nextAttachments.length > 0) {
          await tx.homeworkAttachment.createMany({
            data: nextAttachments.map((att) => ({ ...att, homeworkId: id })),
          });
        }
      }

      return tx.homework.update({
        where: { id },
        data: updateData,
        include: {
          folder: { select: { id: true, name: true } },
          classes: {
            include: {
              classroom: { select: { id: true, name: true, classCode: true } },
            },
          },
          attachments: { orderBy: { orderIndex: "asc" } },
        },
      });
    });

    return NextResponse.json({ homework });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg.includes("Invalid storage key")) {
      return NextResponse.json(
        { error: "Đường dẫn tệp không hợp lệ." },
        { status: 400 }
      );
    }
    console.error("Update homework error:", err);
    return NextResponse.json(
      { error: "Không thể cập nhật bài tập." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Chưa đăng nhập." }, { status: 401 });
  }
  if (session.role !== "TEACHER") {
    return NextResponse.json(
      { error: "Chỉ giáo viên mới có quyền xóa bài tập." },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const existing = await prisma.homework.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json(
      { error: "Không tìm thấy bài tập." },
      { status: 404 }
    );
  }
  if (existing.teacherId !== session.userId) {
    return NextResponse.json(
      { error: "Bạn không có quyền xóa bài tập này." },
      { status: 403 }
    );
  }

  await prisma.homework.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
