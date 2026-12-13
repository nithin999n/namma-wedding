"use client";

import { useRef, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  AlertCircleIcon,
  CameraIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ClockIcon,
  ImagePlusIcon,
  LoaderCircleIcon,
  StarIcon,
  Trash2Icon,
} from "lucide-react";
import { toast } from "sonner";
import { apiRequest, apiPost } from "@/lib/api-client";
import { ErrorCode, type ApiResponse } from "@/lib/api-types";
import { MAX_PHOTO_MB, PHOTO_ACCEPT, photoFileProblem, photoUrl } from "@/lib/photo-rules";
import { cn } from "@/lib/utils";
import type { MyPhoto, MyPhotos } from "@/server/services/photo.service";

type Visibility = MyPhotos["visibility"];
interface Uploading {
  key: string;
  name: string;
  progress: number;
}

/** Multipart upload with progress (fetch cannot report upload progress). Never throws. */
function uploadFile(file: File, onProgress: (pct: number) => void): Promise<ApiResponse<MyPhotos>> {
  const failed = (message: string): ApiResponse<MyPhotos> => ({ success: false, data: null, error: { code: ErrorCode.INTERNAL_ERROR, message } });
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/v1/me/photos");
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onload = () => {
      try {
        resolve(JSON.parse(xhr.responseText) as ApiResponse<MyPhotos>);
      } catch {
        // e.g. the web server's own "too large" page
        resolve(failed(xhr.status === 413 ? `Photos can be up to ${MAX_PHOTO_MB} MB.` : "Upload failed. Please try again."));
      }
    };
    xhr.onerror = () => resolve(failed("Network error. Please check your connection and try again."));
    const form = new FormData();
    form.append("file", file);
    xhr.send(form);
  });
}

const STATUS: Record<MyPhoto["status"], { label: string; className: string }> = {
  PENDING: { label: "Awaiting approval", className: "bg-gold text-accent-foreground" },
  APPROVED: { label: "Approved", className: "bg-emerald-600 text-white" },
  REJECTED: { label: "Not approved", className: "bg-destructive text-white" },
};

export function PhotoManager({ initial }: { initial: MyPhotos }) {
  const router = useRouter();
  const [photos, setPhotos] = useState(initial.photos);
  const [visibility, setVisibility] = useState<Visibility>(initial.visibility);
  const [uploading, setUploading] = useState<Uploading[]>([]);
  const [busy, setBusy] = useState(false);
  const [dropActive, setDropActive] = useState(false);
  const [dragId, setDragId] = useState<string | null>(null);
  const pickRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);

  const max = initial.max;
  const room = max - photos.length - uploading.length;

  function apply(res: ApiResponse<MyPhotos>, success?: string): boolean {
    if (!res.success) {
      toast.error(res.error.message);
      return false;
    }
    setPhotos(res.data.photos);
    setVisibility(res.data.visibility);
    if (success) toast.success(success);
    router.refresh();
    return true;
  }

  async function addFiles(list: FileList | File[]) {
    const files = Array.from(list);
    if (!files.length) return;
    const accepted: File[] = [];
    for (const f of files) {
      const problem = photoFileProblem(f);
      if (problem) toast.error(problem);
      else accepted.push(f);
    }
    const allowed = accepted.slice(0, Math.max(0, room));
    if (accepted.length > allowed.length) toast.error(`You can have up to ${max} photos. Only the first ${allowed.length} will be added.`);
    if (!allowed.length) return;

    const items = allowed.map((f, i) => ({ file: f, key: `${Date.now()}-${i}`, name: f.name }));
    setUploading((u) => [...u, ...items.map(({ key, name }) => ({ key, name, progress: 0 }))]);
    let added = 0;
    // One at a time: the server processes photos one by one anyway, and phones have slow uploads.
    for (const item of items) {
      const res = await uploadFile(item.file, (progress) =>
        setUploading((u) => u.map((x) => (x.key === item.key ? { ...x, progress } : x))),
      );
      setUploading((u) => u.filter((x) => x.key !== item.key));
      if (apply(res)) added++;
    }
    if (added) toast.success(added === 1 ? "Photo added. Our team will check it shortly." : `${added} photos added. Our team will check them shortly.`);
  }

  async function run(action: () => Promise<ApiResponse<MyPhotos>>, success?: string) {
    setBusy(true);
    apply(await action(), success);
    setBusy(false);
  }

  const reorder = (ids: string[]) => run(() => apiRequest<MyPhotos>("/me/photos/order", { method: "PATCH", body: { ids } }));

  function move(id: string, by: -1 | 1) {
    const ids = photos.map((p) => p.id);
    const from = ids.indexOf(id);
    const to = from + by;
    if (from < 0 || to < 0 || to >= ids.length) return;
    [ids[from], ids[to]] = [ids[to]!, ids[from]!];
    setPhotos((p) => ids.map((x) => p.find((q) => q.id === x)!));
    void reorder(ids);
  }

  function dropOn(targetId: string) {
    if (!dragId || dragId === targetId) return;
    const ids = photos.map((p) => p.id).filter((x) => x !== dragId);
    ids.splice(ids.indexOf(targetId), 0, dragId);
    setDragId(null);
    setPhotos((p) => ids.map((x) => p.find((q) => q.id === x)!));
    void reorder(ids);
  }

  function remove(p: MyPhoto) {
    if (!window.confirm(p.isPrimary ? "Delete your main photo? Your next photo becomes the main photo." : "Delete this photo?")) return;
    void run(() => apiRequest<MyPhotos>(`/me/photos/${p.id}`, { method: "DELETE" }), "Photo deleted.");
  }

  const hasFiles = (e: React.DragEvent) => Array.from(e.dataTransfer.types).includes("Files");

  return (
    <section
      id="photos"
      aria-labelledby="photos-title"
      className={cn("scroll-mt-24 rounded-2xl border bg-card p-6 transition-colors sm:p-8", dropActive && "border-gold bg-gold/5")}
      onDragOver={(e) => {
        if (!hasFiles(e) || room <= 0) return;
        e.preventDefault();
        setDropActive(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropActive(false);
      }}
      onDrop={(e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        setDropActive(false);
        void addFiles(e.dataTransfer.files);
      }}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="photos-title" className="text-2xl font-semibold">Photos</h2>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Add up to {max} clear, recent photos (JPG, PNG, WEBP or HEIC, up to {MAX_PHOTO_MB} MB each). Our team checks each photo
            before other members can see it. Please don&apos;t add photos with phone numbers or other people&apos;s faces.
          </p>
        </div>
        <span className="rounded-full bg-secondary px-3 py-1 text-sm font-semibold text-primary" aria-live="polite">
          {photos.length} of {max}
        </span>
      </div>

      <ul className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
        {photos.map((p, i) => (
          <li
            key={p.id}
            draggable={photos.length > 1 && !busy}
            onDragStart={(e) => {
              setDragId(p.id);
              e.dataTransfer.effectAllowed = "move";
            }}
            onDragEnd={() => setDragId(null)}
            onDragOver={(e) => {
              if (dragId && !hasFiles(e)) e.preventDefault();
            }}
            onDrop={(e) => {
              if (hasFiles(e)) return;
              e.preventDefault();
              e.stopPropagation();
              dropOn(p.id);
            }}
            className={cn(
              "group relative flex flex-col overflow-hidden rounded-xl border bg-background transition-[opacity,box-shadow]",
              dragId === p.id && "opacity-40",
              p.isPrimary && "ring-2 ring-gold",
              photos.length > 1 && "cursor-grab active:cursor-grabbing",
            )}
          >
            <div className="relative aspect-[4/5] bg-muted">
              <Image src={photoUrl(p.id, "th")} alt={`Your photo ${i + 1}`} fill unoptimized sizes="(min-width: 640px) 220px, 45vw" className="object-cover" draggable={false} />
              <span className={cn("absolute top-2 left-2 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[0.68rem] font-semibold", STATUS[p.status].className)}>
                {p.status === "PENDING" ? <ClockIcon className="size-3" aria-hidden="true" /> : null}
                {p.status === "REJECTED" ? <AlertCircleIcon className="size-3" aria-hidden="true" /> : null}
                {STATUS[p.status].label}
              </span>
              {p.isPrimary ? (
                <span className="absolute right-2 bottom-2 inline-flex items-center gap-1 rounded-full bg-primary px-2 py-0.5 text-[0.68rem] font-semibold text-primary-foreground">
                  <StarIcon className="size-3 fill-current" aria-hidden="true" /> Main photo
                </span>
              ) : null}
            </div>
            {p.status === "REJECTED" && p.rejectionReason ? (
              <p className="border-t bg-red-50 px-3 py-2 text-xs leading-snug text-red-900">{p.rejectionReason}</p>
            ) : null}
            <div className="mt-auto flex items-center justify-between gap-1 border-t px-1.5 py-1.5">
              <div className="flex">
                <IconButton label="Move earlier" disabled={busy || i === 0} onClick={() => move(p.id, -1)}>
                  <ChevronLeftIcon className="size-4" />
                </IconButton>
                <IconButton label="Move later" disabled={busy || i === photos.length - 1} onClick={() => move(p.id, 1)}>
                  <ChevronRightIcon className="size-4" />
                </IconButton>
              </div>
              <div className="flex">
                {!p.isPrimary ? (
                  <IconButton
                    label="Make main photo"
                    disabled={busy}
                    onClick={() => run(() => apiPost<MyPhotos>(`/me/photos/${p.id}/primary`), "Main photo changed.")}
                  >
                    <StarIcon className="size-4" />
                  </IconButton>
                ) : null}
                <IconButton label="Delete photo" disabled={busy} onClick={() => remove(p)} danger>
                  <Trash2Icon className="size-4" />
                </IconButton>
              </div>
            </div>
          </li>
        ))}

        {uploading.map((u) => (
          <li key={u.key} className="flex aspect-[4/5] flex-col items-center justify-center gap-3 rounded-xl border border-dashed bg-muted/50 p-3 text-center">
            <LoaderCircleIcon className="size-6 animate-spin text-primary" aria-hidden="true" />
            <span className="line-clamp-1 text-xs text-muted-foreground">{u.name}</span>
            <span className="h-1.5 w-full overflow-hidden rounded-full bg-background" role="progressbar" aria-valuenow={u.progress} aria-valuemin={0} aria-valuemax={100} aria-label={`Uploading ${u.name}`}>
              <span className="block h-full rounded-full bg-primary transition-[width]" style={{ width: `${u.progress}%` }} />
            </span>
            <span className="text-xs font-medium">{u.progress < 100 ? `${u.progress}%` : "Processing…"}</span>
          </li>
        ))}

        {room > 0 ? (
          <li className="flex aspect-[4/5] flex-col gap-2">
            <button
              type="button"
              onClick={() => pickRef.current?.click()}
              className={cn(
                "flex flex-1 flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed p-3 text-center transition-colors outline-none hover:border-gold hover:bg-gold/5 focus-visible:ring-3 focus-visible:ring-ring/50",
                dropActive ? "border-gold bg-gold/10" : "border-border",
              )}
            >
              <ImagePlusIcon className="size-7 text-primary" aria-hidden="true" />
              <span className="text-sm font-semibold">{photos.length ? "Add more photos" : "Add photos"}</span>
              <span className="hidden text-xs text-muted-foreground md:block">or drag them here</span>
            </button>
            <button
              type="button"
              onClick={() => cameraRef.current?.click()}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-full border text-sm font-semibold text-primary transition-colors hover:bg-muted md:hidden"
            >
              <CameraIcon className="size-4" aria-hidden="true" /> Take a photo
            </button>
          </li>
        ) : null}
      </ul>

      <input
        ref={pickRef}
        type="file"
        accept={PHOTO_ACCEPT}
        multiple
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => {
          if (e.target.files) void addFiles(e.target.files);
          e.target.value = "";
        }}
      />
      <input
        ref={cameraRef}
        type="file"
        accept="image/*"
        capture
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => {
          if (e.target.files) void addFiles(e.target.files);
          e.target.value = "";
        }}
      />

      {photos.length > 1 ? (
        <p className="mt-3 text-xs text-muted-foreground">
          Drag photos to change their order, or use the arrows. The <span className="font-semibold">main photo</span> is shown in search.
        </p>
      ) : null}

      <fieldset className="mt-6 border-t pt-5">
        <legend className="sr-only">Who can see my photos</legend>
        <p className="text-sm font-semibold" aria-hidden="true">Who can see my photos</p>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {(
            [
              ["ALL_MEMBERS", "All members", "Every logged-in member who can see your profile."],
              ["PAID_MEMBERS", "Paid members only", "Free members see a blurred placeholder instead."],
            ] as const
          ).map(([value, label, hint]) => (
            <label
              key={value}
              className={cn(
                "flex cursor-pointer gap-3 rounded-xl border p-3 transition-colors has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50",
                visibility === value ? "border-primary bg-primary/5" : "hover:bg-muted/60",
              )}
            >
              <input
                type="radio"
                name="photo-visibility"
                value={value}
                checked={visibility === value}
                disabled={busy}
                onChange={() => run(() => apiRequest<MyPhotos>("/me/photos/visibility", { method: "PATCH", body: { visibility: value } }), "Photo privacy saved.")}
                className="mt-1 accent-[var(--primary)]"
              />
              <span>
                <span className="block text-sm font-semibold">{label}</span>
                <span className="block text-xs text-muted-foreground">{hint}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
    </section>
  );
}

function IconButton({
  label,
  onClick,
  disabled,
  danger = false,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className={cn(
        "flex size-9 items-center justify-center rounded-full transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-30",
        danger ? "text-destructive hover:bg-destructive/10" : "text-foreground/70 hover:bg-muted hover:text-primary",
      )}
    >
      {children}
    </button>
  );
}
