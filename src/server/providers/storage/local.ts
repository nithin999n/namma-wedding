import { randomBytes } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type { StorageProvider } from "./types";

const KEY_PATTERN = /^[a-z0-9]+(?:\/[a-z0-9]+)*(?:\.[a-z0-9]+)*$/;

/**
 * Files on the server's disk, under UPLOAD_DIR (production: /var/lib/nammawedding/uploads, outside the code
 * folder, so deploys never touch it). Nginx does not serve this folder: photos only leave through the app.
 */
export class LocalStorageProvider implements StorageProvider {
  private readonly root: string;

  constructor(uploadDir: string) {
    this.root = path.resolve(uploadDir);
  }

  /** Absolute path for a key, refusing anything that could step outside the upload folder. */
  private file(key: string): string {
    if (!KEY_PATTERN.test(key)) throw new Error("Invalid storage key");
    const full = path.resolve(this.root, key);
    if (!full.startsWith(this.root + path.sep)) throw new Error("Invalid storage key");
    return full;
  }

  async put(key: string, data: Buffer): Promise<void> {
    const target = this.file(key);
    await mkdir(path.dirname(target), { recursive: true });
    // Write to a temporary name first, so a half-written file is never served.
    const temp = `${target}.${randomBytes(6).toString("hex")}.tmp`;
    await writeFile(temp, data, { mode: 0o640 });
    await rename(temp, target);
  }

  async get(key: string): Promise<Buffer | null> {
    try {
      return await readFile(this.file(key));
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw err;
    }
  }

  async delete(key: string): Promise<void> {
    await rm(this.file(key), { force: true });
  }
}
