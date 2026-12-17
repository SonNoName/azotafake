import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";

const TYPES = ["HOMEWORK", "EXAM"] as const;

export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Vui lòng đăng nhập." }, { status: 401 });
  if (user.role !== "TEACHER") return NextResponse.json({ error: "Chỉ giáo viên được quản lý thư mục." }, { status: 403 });
  const t = new URL(req.url).searchParams.get("type");
  const type = TYPES.find((x) => x === t);
  const folders = await prisma.folder.findMany({
    where: { teacherId: user.userId, ...(type ? { type } : {}) },
    orderBy: { createdAt: "asc" },
  });
  return NextResponse.json({ folders });
}

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Vui lòng đăng nhập." }, { status: 401 });
  if (user.role !== "TEACHER") return NextResponse.json({ error: "Chỉ giáo viên được quản lý thư mục." }, { status: 403 });
  const body = await req.json().catch(() => null);
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  const type = TYPES.find((x) => x === body?.type);
  if (!name) return NextResponse.json({ error: "Tên thư mục không được để trống." }, { status: 400 });
  if (!type) return NextResponse.json({ error: "Loại thư mục không hợp lệ." }, { status: 400 });
  const parentId: string | null = typeof body?.parentId === "string" && body.parentId ? body.parentId : null;
  if (parentId) {
    const parent = await prisma.folder.findUnique({ where: { id: parentId } });
    if (!parent) return NextResponse.json({ error: "Không tìm thấy thư mục cha." }, { status: 404 });
    if (parent.teacherId !== user.userId) return NextResponse.json({ error: "Bạn không có quyền với thư mục này." }, { status: 403 });
    if (parent.type !== type) return NextResponse.json({ error: "Loại thư mục không khớp thư mục cha." }, { status: 400 });
  }
  const folder = await prisma.folder.create({ data: { name, type, parentId, teacherId: user.userId } });
  return NextResponse.json({ folder }, { status: 201 });
}
