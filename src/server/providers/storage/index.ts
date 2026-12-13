import "server-only";
import { env } from "@/server/env";
import { LocalStorageProvider } from "./local";
import type { StorageProvider } from "./types";

export type { StorageProvider } from "./types";

let instance: StorageProvider | undefined;

/** The configured storage (STORAGE_DRIVER). */
export function getStorage(): StorageProvider {
  if (instance) return instance;
  const e = env();
  switch (e.STORAGE_DRIVER) {
    case "local":
      instance = new LocalStorageProvider(e.UPLOAD_DIR);
      return instance;
    case "s3":
      throw new Error('STORAGE_DRIVER "s3" is not added yet. Use "local".');
  }
}
