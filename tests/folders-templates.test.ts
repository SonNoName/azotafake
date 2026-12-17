import { beforeEach, describe, expect, it, vi } from "vitest";

type FolderRecord = {
  id: string;
  name: string;
  type: "HOMEWORK" | "EXAM";
  parentId: string | null;
  teacherId: string;
  createdAt: Date;
};

type TemplateRecord = {
  id: string;
  teacherId: string;
  content: string;
  createdAt: Date;
};

const state = {
  currentUser: null as { userId: string; role: "TEACHER" | "STUDENT"; fullName: string } | null,
  folders: new Map<string, FolderRecord>(),
  templates: new Map<string, TemplateRecord>(),
};

vi.mock("@/lib/auth", () => ({
  getSessionUser: vi.fn(async () => state.currentUser),
}));

vi.mock("@/lib/db", () => ({
  prisma: {
    folder: {
      findMany: vi.fn(async ({ where }: { where: { teacherId: string; type?: "HOMEWORK" | "EXAM" } }) => {
        return [...state.folders.values()].filter(
          (f) => f.teacherId === where.teacherId && (!where.type || f.type === where.type)
        );
      }),
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
        return state.folders.get(where.id) ?? null;
      }),
      create: vi.fn(
        async ({
          data,
        }: {
          data: { name: string; type: "HOMEWORK" | "EXAM"; parentId?: string | null; teacherId: string };
        }) => {
          const created: FolderRecord = {
            id: `fld_${state.folders.size + 1}`,
            name: data.name,
            type: data.type,
            parentId: data.parentId ?? null,
            teacherId: data.teacherId,
            createdAt: new Date(),
          };
          state.folders.set(created.id, created);
          return created;
        }
      ),
      update: vi.fn(
        async ({ where, data }: { where: { id: string }; data: Partial<FolderRecord> }) => {
          const existing = state.folders.get(where.id);
          if (!existing) throw new Error("Folder not found");
          const updated = { ...existing, ...data };
          state.folders.set(where.id, updated);
          return updated;
        }
      ),
      delete: vi.fn(async ({ where }: { where: { id: string } }) => {
        const existing = state.folders.get(where.id);
        state.folders.delete(where.id);
        return existing;
      }),
    },
    commentTemplate: {
      findMany: vi.fn(async ({ where }: { where: { teacherId: string } }) => {
        return [...state.templates.values()].filter((t) => t.teacherId === where.teacherId);
      }),
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
        return state.templates.get(where.id) ?? null;
      }),
      create: vi.fn(async ({ data }: { data: { teacherId: string; content: string } }) => {
        const created: TemplateRecord = {
          id: `tpl_${state.templates.size + 1}`,
          teacherId: data.teacherId,
          content: data.content,
          createdAt: new Date(),
        };
        state.templates.set(created.id, created);
        return created;
      }),
      update: vi.fn(
        async ({ where, data }: { where: { id: string }; data: { content: string } }) => {
          const existing = state.templates.get(where.id);
          if (!existing) throw new Error("Template not found");
          const updated = { ...existing, ...data };
          state.templates.set(where.id, updated);
          return updated;
        }
      ),
      delete: vi.fn(async ({ where }: { where: { id: string } }) => {
        const existing = state.templates.get(where.id);
        state.templates.delete(where.id);
        return existing;
      }),
    },
  },
}));

import { GET as getFolders, POST as createFolder } from "@/app/api/folders/route";
import { PATCH as updateFolder, DELETE as deleteFolder } from "@/app/api/folders/[id]/route";
import {
  GET as getTemplates,
  POST as createTemplate,
} from "@/app/api/comment-templates/route";
import {
  PATCH as updateTemplate,
  DELETE as deleteTemplate,
} from "@/app/api/comment-templates/[id]/route";

describe("Quản lý thư mục (/api/folders) & Kho nhận xét (/api/comment-templates)", () => {
  beforeEach(() => {
    state.folders.clear();
    state.templates.clear();
    state.currentUser = {
      userId: "teacher_1",
      role: "TEACHER",
      fullName: "Cô Lan",
    };
  });

  it("supports hierarchical folder CRUD scoped to teacherId and type (HOMEWORK | EXAM)", async () => {
    const rootRes = await createFolder(
      new Request("http://localhost/api/folders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: " Đại số 12 ", type: "HOMEWORK" }),
      })
    );
    expect(rootRes.status).toBe(201);
    const { folder: rootFolder } = await rootRes.json();
    expect(rootFolder.name).toBe("Đại số 12");
    expect(rootFolder.parentId).toBeNull();

    const childRes = await createFolder(
      new Request("http://localhost/api/folders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Chương 1: Hàm số",
          type: "HOMEWORK",
          parentId: rootFolder.id,
        }),
      })
    );
    expect(childRes.status).toBe(201);
    const { folder: childFolder } = await childRes.json();
    expect(childFolder.parentId).toBe(rootFolder.id);

    // Exam folder should not appear in HOMEWORK filter
    await createFolder(
      new Request("http://localhost/api/folders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Đề thi giữa kỳ", type: "EXAM" }),
      })
    );

    const listHwRes = await getFolders(
      new Request("http://localhost/api/folders?type=HOMEWORK")
    );
    expect(listHwRes.status).toBe(200);
    const hwData = await listHwRes.json();
    expect(hwData.folders).toHaveLength(2);

    const renameRes = await updateFolder(
      new Request(`http://localhost/api/folders/${childFolder.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Chương 1: Ứng dụng đạo hàm" }),
      }),
      { params: Promise.resolve({ id: childFolder.id }) }
    );
    expect(renameRes.status).toBe(200);
    const renamed = await renameRes.json();
    expect(renamed.folder.name).toBe("Chương 1: Ứng dụng đạo hàm");
  });

  it("enforces teacher isolation with 403 Forbidden when accessing another teacher's folder", async () => {
    const createRes = await createFolder(
      new Request("http://localhost/api/folders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Thư mục riêng Cô Lan", type: "EXAM" }),
      })
    );
    const { folder } = await createRes.json();

    // Switch to another teacher
    state.currentUser = {
      userId: "teacher_2",
      role: "TEACHER",
      fullName: "Thầy Minh",
    };

    const listOther = await getFolders(new Request("http://localhost/api/folders"));
    const otherData = await listOther.json();
    expect(otherData.folders).toHaveLength(0);

    const nestUnderOther = await createFolder(
      new Request("http://localhost/api/folders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Thư mục con trái phép",
          type: "EXAM",
          parentId: folder.id,
        }),
      })
    );
    expect(nestUnderOther.status).toBe(403);

    const patchOther = await updateFolder(
      new Request(`http://localhost/api/folders/${folder.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Sửa trái phép" }),
      }),
      { params: Promise.resolve({ id: folder.id }) }
    );
    expect(patchOther.status).toBe(403);

    const deleteOther = await deleteFolder(
      new Request(`http://localhost/api/folders/${folder.id}`, { method: "DELETE" }),
      { params: Promise.resolve({ id: folder.id }) }
    );
    expect(deleteOther.status).toBe(403);
  });

  it("supports Kho nhận xét CRUD and blocks cross-teacher modification/deletion with 403", async () => {
    const createRes = await createTemplate(
      new Request("http://localhost/api/comment-templates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: " trình bày sạch đẹp, lập luận chặt chẽ! " }),
      })
    );
    expect(createRes.status).toBe(201);
    const { template } = await createRes.json();
    expect(template.content).toBe("trình bày sạch đẹp, lập luận chặt chẽ!");

    // Student gets 403
    state.currentUser = {
      userId: "student_1",
      role: "STUDENT",
      fullName: "Em Học Sinh",
    };
    const studentGet = await getTemplates();
    expect(studentGet.status).toBe(403);

    // Other teacher gets 403 on PATCH / DELETE
    state.currentUser = {
      userId: "teacher_2",
      role: "TEACHER",
      fullName: "Thầy Minh",
    };
    const patchForbidden = await updateTemplate(
      new Request(`http://localhost/api/comment-templates/${template.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: "Sửa nhận xét" }),
      }),
      { params: Promise.resolve({ id: template.id }) }
    );
    expect(patchForbidden.status).toBe(403);

    const deleteForbidden = await deleteTemplate(
      new Request(`http://localhost/api/comment-templates/${template.id}`, {
        method: "DELETE",
      }),
      { params: Promise.resolve({ id: template.id }) }
    );
    expect(deleteForbidden.status).toBe(403);

    // Owner teacher can update and delete
    state.currentUser = {
      userId: "teacher_1",
      role: "TEACHER",
      fullName: "Cô Lan",
    };
    const patchOk = await updateTemplate(
      new Request(`http://localhost/api/comment-templates/${template.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: "Bài làm tốt, cần chú ý điều kiện xác định." }),
      }),
      { params: Promise.resolve({ id: template.id }) }
    );
    expect(patchOk.status).toBe(200);

    const deleteOk = await deleteTemplate(
      new Request(`http://localhost/api/comment-templates/${template.id}`, {
        method: "DELETE",
      }),
      { params: Promise.resolve({ id: template.id }) }
    );
    expect(deleteOk.status).toBe(200);

    const afterList = await getTemplates();
    const afterData = await afterList.json();
    expect(afterData.templates).toHaveLength(0);
  });
});
