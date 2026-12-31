import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { generateHomeworkSlug } from "@/lib/homework-grading";
import { sanitizeStorageKey, validateUploadFile } from "@/lib/storage";

interface AttachmentInput {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  storageKey: string;
}

export async function GET(req: Request) {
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

  const { searchParams } = new URL(req.url);
  const folderIdParam = searchParams.get("folderId");

  const where: {
    teacherId: string;
    folderId?: string | null;
  } = {
    teacherId: session.userId,
  };

  if (folderIdParam === "root" || folderIdParam === "unassigned") {
    where.folderId = null;
  } else if (folderIdParam) {
    where.folderId = folderIdParam;
  }

  const homeworks = await prisma.homework.findMany({
    where,
    orderBy: { createdAt: "desc" },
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

  return NextResponse.json({ homeworks });
}

export async function POST(req: Request) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Chưa đăng nhập." }, { status: 401 });
  }
  if (session.role !== "TEACHER") {
    return NextResponse.json(
      { error: "Chỉ giáo viên mới có quyền tạo bài tập." },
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

    const title = typeof body.title === "string" ? body.title.trim() : "";
    if (!title) {
      return NextResponse.json(
        { error: "Vui lòng nhập tiêu đề bài tập." },
        { status: 400 }
      );
    }

    const description =
      typeof body.description === "string" && body.description.trim()
        ? body.description.trim()
        : null;

    let folderId: string | null = null;
    if (typeof body.folderId === "string" && body.folderId.trim()) {
      const folder = await prisma.folder.findFirst({
        where: {
          id: body.folderId.trim(),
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
      folderId = folder.id;
    }

    let deadline: Date | null = null;
    if (body.deadline !== undefined && body.deadline !== null && body.deadline !== "") {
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
      deadline = parsed;
    }

    const allowLateSubmission = Boolean(body.allowLateSubmission);
    const requireLogin =
      typeof body.requireLogin === "boolean" ? body.requireLogin : true;
    let maxScore = 10;
    if (body.maxScore !== undefined && body.maxScore !== null && body.maxScore !== "") {
      if (typeof body.maxScore === "boolean") {
        return NextResponse.json(
          { error: "Thang điểm phải lớn hơn 0 và không vượt quá 1000." },
          { status: 400 }
        );
      }
      const parsedMaxScore = Number(body.maxScore);
      if (!Number.isFinite(parsedMaxScore) || parsedMaxScore <= 0 || parsedMaxScore > 1000) {
        return NextResponse.json(
          { error: "Thang điểm phải lớn hơn 0 và không vượt quá 1000." },
          { status: 400 }
        );
      }
      maxScore = parsedMaxScore;
    }

    const rawClassIds: string[] = Array.isArray(body.classIds)
      ? Array.from(
          new Set(
            body.classIds
              .filter((id: unknown): id is string => typeof id === "string")
              .map((id) => id.trim())
              .filter((id) => id.length > 0)
          )
        )
      : [];

    if (rawClassIds.length > 0) {
      const ownedClasses = await prisma.classroom.findMany({
        where: { id: { in: rawClassIds }, teacherId: session.userId },
        select: { id: true },
      });
      const ownedIds = new Set(ownedClasses.map((c) => c.id));
      if (!rawClassIds.every((cid) => ownedIds.has(cid))) {
        return NextResponse.json(
          { error: "Một hoặc nhiều lớp học không thuộc quyền quản lý của bạn." },
          { status: 403 }
        );
      }
    }

    const rawAttachments: AttachmentInput[] = Array.isArray(body.attachments)
      ? (body.attachments as AttachmentInput[])
      : [];
    if (rawAttachments.length > 20) {
      return NextResponse.json(
        { error: "Chỉ được đính kèm tối đa 20 tệp cho mỗi bài tập." },
        { status: 400 }
      );
    }
    const cleanAttachments: AttachmentInput[] = [];

    for (const att of rawAttachments) {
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
      const storageKey = sanitizeStorageKey(String(att.storageKey || ""));
      cleanAttachments.push({
        fileName: String(att.fileName),
        mimeType: String(att.mimeType || "application/octet-stream"),
        sizeBytes,
        storageKey,
      });
    }

    let slug = generateHomeworkSlug(8);
    for (let attempt = 0; attempt < 5; attempt++) {
      const exists = await prisma.homework.findUnique({ where: { slug } });
      if (!exists) break;
      slug = generateHomeworkSlug(8);
    }

    const homework = await prisma.homework.create({
      data: {
        slug,
        title,
        description,
        teacherId: session.userId,
        folderId,
        deadline,
        allowLateSubmission,
        requireLogin,
        maxScore,
        classes:
          rawClassIds.length > 0
            ? {
                create: rawClassIds.map((classId) => ({ classId })),
              }
            : undefined,
        attachments:
          cleanAttachments.length > 0
            ? {
                create: cleanAttachments.map((att, idx) => ({
                  ...att,
                  orderIndex: idx,
                })),
              }
            : undefined,
      },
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

    return NextResponse.json({ homework }, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg.includes("Invalid storage key")) {
      return NextResponse.json(
        { error: "Đường dẫn tệp đính kèm không hợp lệ." },
        { status: 400 }
      );
    }
    console.error("Create homework error:", err);
    return NextResponse.json(
      { error: "Không thể tạo bài tập." },
      { status: 500 }
    );
  }
}
