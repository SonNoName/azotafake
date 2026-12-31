import { describe, expect, it, beforeEach, afterEach, vi } from "vitest";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { validateUploadFile } from "@/lib/storage/validate";
import {
  LocalStorageProvider,
  resolveDefaultLocalUploadDir,
} from "@/lib/storage/local";

vi.mock("@/lib/auth", () => ({
  getSessionUser: vi.fn(async () => ({
    userId: "teacher_1",
    role: "TEACHER",
    fullName: "Cô Lan",
  })),
  getGuestIdFromCookies: vi.fn(async () => null),
}));

describe("validateUploadFile", () => {
  it("allows supported image, document, audio, and video formats within size limit", () => {
    expect(validateUploadFile("bai-lam.jpg", "image/jpeg", 1024).ok).toBe(true);
    expect(validateUploadFile("de-thi.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", 500_000).ok).toBe(true);
    expect(validateUploadFile("de.pdf", "application/pdf", 2_000_000).ok).toBe(true);
    expect(validateUploadFile("nghe.mp3", "audio/mpeg", 1_000_000).ok).toBe(true);
    expect(validateUploadFile("video.mp4", "video/mp4", 5_000_000).ok).toBe(true);
  });

  it("rejects .wmv, .svg, .exe, .html, and oversized files", () => {
    expect(validateUploadFile("clip.wmv", "video/x-ms-wmv", 1024).ok).toBe(false);
    expect(validateUploadFile("xss.svg", "image/svg+xml", 1024).ok).toBe(false);
    expect(validateUploadFile("run.exe", "application/x-msdownload", 1024).ok).toBe(false);
    expect(validateUploadFile("page.html", "text/html", 1024).ok).toBe(false);
    expect(validateUploadFile("huge.pdf", "application/pdf", 26 * 1024 * 1024).ok).toBe(false);
  });
});

describe("LocalStorageProvider", () => {
  let tmpDir: string;
  let storage: LocalStorageProvider;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "azota-storage-"));
    storage = new LocalStorageProvider(tmpDir);
  });

  afterEach(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it("uploads and reads back buffers identically", async () => {
    const content = Buffer.from("hello azota pdf");
    const { key } = await storage.upload("homework/test.pdf", content, "application/pdf");
    const readBack = await storage.getBuffer(key);
    expect(readBack.equals(content)).toBe(true);
  });

  it("rejects path traversal keys like ../etc/passwd", async () => {
    await expect(storage.getBuffer("../etc/passwd")).rejects.toThrow(/Invalid storage key/i);
    await expect(storage.upload("../../evil.txt", Buffer.from("x"), "text/plain")).rejects.toThrow(/Invalid storage key/i);
  });
});

describe("resolveDefaultLocalUploadDir", () => {
  it("resolves LOCAL_UPLOAD_DIR, Vercel/Lambda /tmp fallback, or cwd .uploads", () => {
    expect(resolveDefaultLocalUploadDir({}, "/srv/app")).toBe(
      path.resolve("/srv/app", ".uploads")
    );
    expect(resolveDefaultLocalUploadDir({ VERCEL: "1" }, "/var/task")).toBe(
      path.join(os.tmpdir(), "azuta-uploads")
    );
    expect(
      resolveDefaultLocalUploadDir({ AWS_LAMBDA_FUNCTION_NAME: "azuta-fn" }, "/var/task")
    ).toBe(path.join(os.tmpdir(), "azuta-uploads"));
    expect(
      resolveDefaultLocalUploadDir(
        { VERCEL: "1", LOCAL_UPLOAD_DIR: "/custom/uploads" },
        "/var/task"
      )
    ).toBe(path.resolve("/custom/uploads"));
  });
});

describe("GET /api/files/[...key] Content-Disposition hardening", () => {
  let tmpDir: string;
  const prevUploadDir = process.env.LOCAL_UPLOAD_DIR;
  const prevDriver = process.env.STORAGE_DRIVER;
  const prevBlobToken = process.env.BLOB_READ_WRITE_TOKEN;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "azota-file-serve-"));
    process.env.LOCAL_UPLOAD_DIR = tmpDir;
    delete process.env.STORAGE_DRIVER;
    delete process.env.BLOB_READ_WRITE_TOKEN;
    vi.resetModules();

    const provider = new LocalStorageProvider(tmpDir);
    await provider.upload("homework/preview.png", Buffer.from("png"), "image/png");
    await provider.upload("homework/sheet.pdf", Buffer.from("pdf"), "application/pdf");
    await provider.upload("homework/song.mp3", Buffer.from("mp3"), "audio/mpeg");
    await provider.upload("homework/clip.mp4", Buffer.from("mp4"), "video/mp4");
    await provider.upload(
      "homework/Đề thi Toán.docx",
      Buffer.from("docx"),
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    );
    await provider.upload(
      "homework/bang-diem.xlsx",
      Buffer.from("xlsx"),
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    await provider.upload("homework/raw.bin", Buffer.from("bin"), "application/octet-stream");
  });

  afterEach(async () => {
    if (prevUploadDir === undefined) delete process.env.LOCAL_UPLOAD_DIR;
    else process.env.LOCAL_UPLOAD_DIR = prevUploadDir;
    if (prevDriver === undefined) delete process.env.STORAGE_DRIVER;
    else process.env.STORAGE_DRIVER = prevDriver;
    if (prevBlobToken === undefined) delete process.env.BLOB_READ_WRITE_TOKEN;
    else process.env.BLOB_READ_WRITE_TOKEN = prevBlobToken;
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it("serves safe preview media inline and forces attachment with sanitized ASCII filenames on documents/unknown types", async () => {
    const { GET } = await import("@/app/api/files/[...key]/route");

    for (const file of ["preview.png", "sheet.pdf", "song.mp3", "clip.mp4"]) {
      const res = await GET(new Request(`http://localhost/api/files/homework/${file}`), {
        params: Promise.resolve({ key: ["homework", file] }),
      });
      expect(res.status).toBe(200);
      expect(res.headers.get("Content-Disposition")).toBe("inline");
      expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
    }

    const docxRes = await GET(
      new Request("http://localhost/api/files/homework/docx"),
      { params: Promise.resolve({ key: ["homework", "Đề thi Toán.docx"] }) }
    );
    expect(docxRes.status).toBe(200);
    expect(docxRes.headers.get("Content-Disposition")).toBe(
      'attachment; filename="De_thi_Toan.docx"'
    );
    expect(docxRes.headers.get("X-Content-Type-Options")).toBe("nosniff");

    const xlsxRes = await GET(
      new Request("http://localhost/api/files/homework/bang-diem.xlsx"),
      { params: Promise.resolve({ key: ["homework", "bang-diem.xlsx"] }) }
    );
    expect(xlsxRes.status).toBe(200);
    expect(xlsxRes.headers.get("Content-Disposition")).toBe(
      'attachment; filename="bang-diem.xlsx"'
    );

    const binRes = await GET(
      new Request("http://localhost/api/files/homework/raw.bin"),
      { params: Promise.resolve({ key: ["homework", "raw.bin"] }) }
    );
    expect(binRes.status).toBe(200);
    expect(binRes.headers.get("Content-Disposition")).toBe(
      'attachment; filename="raw.bin"'
    );

    const traversalRes = await GET(
      new Request("http://localhost/api/files/.."),
      { params: Promise.resolve({ key: ["..", "secret.txt"] }) }
    );
    expect(traversalRes.status).toBe(400);
  });
});
