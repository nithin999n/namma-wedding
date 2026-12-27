import "server-only";
import { getStorage } from "@/server/providers/storage";

/** One processed WebP per story. */
export const storyFile = (key: string) => `${key}.lg.webp`;

export async function deleteStoryFiles(key: string | null): Promise<void> {
  if (!key) return;
  await getStorage().delete(storyFile(key)).catch((err: unknown) => console.error("[stories] could not delete a photo:", err instanceof Error ? err.message : err));
}
