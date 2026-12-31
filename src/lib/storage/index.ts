import { LocalStorageProvider } from "./local";
import { VercelBlobStorageProvider } from "./vercel-blob";
import type { StorageProvider } from "./types";

let cachedProvider: StorageProvider | null = null;

export function getStorageProvider(): StorageProvider {
  if (cachedProvider) return cachedProvider;

  const driver = process.env.STORAGE_DRIVER?.toLowerCase();
  if (driver === "vercel-blob" || (!driver && process.env.BLOB_READ_WRITE_TOKEN)) {
    cachedProvider = new VercelBlobStorageProvider();
  } else {
    cachedProvider = new LocalStorageProvider();
  }
  return cachedProvider;
}

export * from "./local";
export * from "./types";
export * from "./validate";
