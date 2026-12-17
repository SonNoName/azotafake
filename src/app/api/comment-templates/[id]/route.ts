import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";

type Ctx = { params: Promise<{ id: string }> };

async function authorize(id: string) {
  const user = await getSessionUser();
  if (!user) return { error: NextResponse.json({ error: "Vui lòng đăng nhập." }, { status: 401 }) };
  if (user.role !== "TEACHER") return { error: NextResponse.json({ error: "Chỉ giáo viên được dùng kho nhận xét." }, { status: 403 }) };
  const t = await prisma.commentTemplate.findUnique({ where: { id } });
  if (!t) return { error: NextResponse.json({ error: "Không tìm thấy nhận xét." }, { status: 404 }) };
  if (t.teacherId !== user.userId) return { error: NextResponse.json({ error: "Bạn không có quyền với nhận xét này." }, { status: 403 }) };
  return { user };
}

export async function PATCH(req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const auth = await authorize(id);
  if (auth.error) return auth.error;
  const body = await req.json().catch(() => null);
  const content = typeof body?.content === "string" ? body.content.trim() : "";
  if (!content) return NextResponse.json({ error: "Nội dung nhận xét không được để trống." }, { status: 400 });
  const template = await prisma.commentTemplate.update({ where: { id }, data: { content } });
  return NextResponse.json({ template });
}

export async function DELETE(_req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const auth = await authorize(id);
  if (auth.error) return auth.error;
  await prisma.commentTemplate.delete({ where: { id } });
  return NextResponse.json({ success: true });
}
