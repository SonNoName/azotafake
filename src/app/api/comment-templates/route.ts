import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";

export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Vui lòng đăng nhập." }, { status: 401 });
  if (user.role !== "TEACHER") return NextResponse.json({ error: "Chỉ giáo viên được dùng kho nhận xét." }, { status: 403 });
  const templates = await prisma.commentTemplate.findMany({ where: { teacherId: user.userId }, orderBy: { createdAt: "desc" } });
  return NextResponse.json({ templates });
}

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Vui lòng đăng nhập." }, { status: 401 });
  if (user.role !== "TEACHER") return NextResponse.json({ error: "Chỉ giáo viên được dùng kho nhận xét." }, { status: 403 });
  const body = await req.json().catch(() => null);
  const content = typeof body?.content === "string" ? body.content.trim() : "";
  if (!content) return NextResponse.json({ error: "Nội dung nhận xét không được để trống." }, { status: 400 });
  const template = await prisma.commentTemplate.create({ data: { teacherId: user.userId, content } });
  return NextResponse.json({ template }, { status: 201 });
}
