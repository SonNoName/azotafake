import { describe, expect, it, beforeEach, afterEach } from "vitest";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { validateUploadFile } from "@/lib/storage/validate";
import { LocalStorageProvider } from "@/lib/storage/local";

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
