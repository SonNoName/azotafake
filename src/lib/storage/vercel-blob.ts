import { put, del } from "@vercel/blob";
import type { StorageProvider, StoredObject } from "./types";
import { sanitizeStorageKey } from "./validate";

export class VercelBlobStorageProvider implements StorageProvider {
  async upload(key: string, buffer: Buffer, mimeType: string): Promise<StoredObject> {
    const cleanKey = sanitizeStorageKey(key);
    const blob = await put(cleanKey, buffer, {
      access: "public",
      contentType: mimeType,
      addRandomSuffix: false,
    });
    return {
      key: blob.url,
      url: blob.url,
      sizeBytes: buffer.byteLength,
      mimeType,
    };
  }

  async getBuffer(key: string): Promise<Buffer> {
    const res = await fetch(key);
    if (!res.ok) {
      throw new Error(`Failed to fetch blob (${res.status})`);
    }
    return Buffer.from(await res.arrayBuffer());
  }

  async delete(key: string): Promise<void> {
    await del(key);
  }

  getUrl(key: string): string {
    return key;
  }
}
