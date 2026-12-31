import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { StorageProvider, StoredObject } from "./types";
import { sanitizeStorageKey } from "./validate";

export function resolveDefaultLocalUploadDir(
  env: Record<string, string | undefined> = process.env,
  cwd = process.cwd()
): string {
  const customDir = env.LOCAL_UPLOAD_DIR?.trim();
  if (customDir) {
    return path.resolve(customDir);
  }
  if (env.VERCEL?.trim() || env.AWS_LAMBDA_FUNCTION_NAME?.trim()) {
    return path.join(os.tmpdir(), "azuta-uploads");
  }
  return path.resolve(cwd, ".uploads");
}

export class LocalStorageProvider implements StorageProvider {
  private readonly rootDir: string;

  constructor(rootDir = resolveDefaultLocalUploadDir()) {
    this.rootDir = path.resolve(rootDir);
  }

  private resolveSafePath(key: string): { cleanKey: string; fullPath: string } {
    const cleanKey = sanitizeStorageKey(key);
    const fullPath = path.resolve(this.rootDir, cleanKey);
    const rootWithSep = this.rootDir.endsWith(path.sep)
      ? this.rootDir
      : this.rootDir + path.sep;
    if (!fullPath.startsWith(rootWithSep)) {
      throw new Error("Invalid storage key");
    }
    return { cleanKey, fullPath };
  }

  async upload(key: string, buffer: Buffer, mimeType: string): Promise<StoredObject> {
    const { cleanKey, fullPath } = this.resolveSafePath(key);
    await fs.mkdir(path.dirname(fullPath), { recursive: true });
    await fs.writeFile(fullPath, buffer);
    return {
      key: cleanKey,
      url: this.getUrl(cleanKey),
      sizeBytes: buffer.byteLength,
      mimeType,
    };
  }

  async getBuffer(key: string): Promise<Buffer> {
    const { fullPath } = this.resolveSafePath(key);
    return fs.readFile(fullPath);
  }

  async delete(key: string): Promise<void> {
    const { fullPath } = this.resolveSafePath(key);
    await fs.rm(fullPath, { force: true });
  }

  getUrl(key: string): string {
    const cleanKey = sanitizeStorageKey(key);
    return `/api/files/${cleanKey.split("/").map(encodeURIComponent).join("/")}`;
  }
}
