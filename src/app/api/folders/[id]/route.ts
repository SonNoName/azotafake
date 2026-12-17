import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";

type Ctx = { params: Promise<{ id: string }> };

async function authorize(id: string) {
  const user = await getSessionUser();
  if (!user) return { error: NextResponse.json({ error: "Vui lòng đăng nhập." }, { status: 401 }) };
  if (user.role !== "TEACHER") return { error: NextResponse.json({ error: "Chỉ giáo viên được quản lý thư mục." }, { status: 403 }) };
  const folder = await prisma.folder.findUnique({ where: { id } });
  if (!folder) return { error: NextResponse.json({ error: "Không tìm thấy thư mục." }, { status: 404 }) };
  if (folder.teacherId !== user.userId) return { error: NextResponse.json({ error: "Bạn không có quyền với thư mục này." }, { status: 403 }) };
  return { user, folder };
}

export async function PATCH(req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const auth = await authorize(id);
  if (auth.error) return auth.error;
  const body = await req.json().catch(() => null);
  const data: { name?: string; parentId?: string | null } = {};
  if (typeof body?.name === "string") {
    const name = body.name.trim();
    if (!name) return NextResponse.json({ error: "Tên thư mục không được để trống." }, { status: 400 });
    data.name = name;
  }
  if (body && "parentId" in body) {
    const pid: string | null = body.parentId || null;
    if (pid) {
      if (pid === id) return NextResponse.json({ error: "Thư mục cha không hợp lệ." }, { status: 400 });
      const parent = await prisma.folder.findUnique({ where: { id: pid } });
      if (!parent) return NextResponse.json({ error: "Không tìm thấy thư mục cha." }, { status: 404 });
      if (parent.teacherId !== auth.user!.userId) return NextResponse.json({ error: "Bạn không có quyền với thư mục này." }, { status: 403 });
      if (parent.type !== auth.folder!.type) return NextResponse.json({ error: "Loại thư mục không khớp." }, { status: 400 });
      // prevent cycles
      let cur: typeof parent | null = parent;
      while (cur?.parentId) {
        if (cur.parentId === id) return NextResponse.json({ error: "Thư mục cha không hợp lệ." }, { status: 400 });
        cur = await prisma.folder.findUnique({ where: { id: cur.parentId } });
      }
    }
    data.parentId = pid;
  }
  const folder = await prisma.folder.update({ where: { id }, data });
  return NextResponse.json({ folder });
}

export async function DELETE(_req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const auth = await authorize(id);
  if (auth.error) return auth.error;
  await prisma.folder.delete({ where: { id } });
  return NextResponse.json({ success: true });
}
