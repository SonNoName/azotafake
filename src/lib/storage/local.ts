import fs from "node:fs/promises";
import path from "node:path";
import type { StorageProvider, StoredObject } from "./types";
import { sanitizeStorageKey } from "./validate";

export class LocalStorageProvider implements StorageProvider {
  private readonly rootDir: string;

  constructor(rootDir = path.resolve(process.cwd(), ".uploads")) {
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
