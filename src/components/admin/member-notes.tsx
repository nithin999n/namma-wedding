"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { apiPost } from "@/lib/api-client";

/** Adds a private note (about a member or a match). `path` is the API path that takes { body }. */
export function AddNote({ path }: { path: string }) {
  const id = useId();
  const router = useRouter();
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    const res = await apiPost(path, { body });
    setPending(false);
    if (!res.success) return setError(res.error.fields?.body ?? res.error.message);
    toast.success("Note saved.");
    setBody("");
    router.refresh();
  }

  return (
    <form onSubmit={save} noValidate className="space-y-2">
      <label htmlFor={`${id}-note`} className="text-sm font-medium">Add a note</label>
      <textarea
        id={`${id}-note`}
        rows={3}
        maxLength={2000}
        value={body}
        onChange={(e) => setBody(e.target.value)}
        className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40"
      />
      {error ? <p role="alert" className="text-sm font-medium text-destructive">{error}</p> : null}
      <Button type="submit" disabled={pending || !body.trim()} className="h-11 rounded-full px-6">{pending ? "Saving…" : "Save note"}</Button>
    </form>
  );
}
