/**
 * Turns an uploaded photo into the two files we keep: a large WebP (1200px) and a thumbnail (400px wide).
 * The original upload is never stored. All metadata is dropped, including EXIF and GPS location.
 *
 * Server code only. It has no "server-only" import so the unit tests can load it directly.
 */
import { Worker } from "node:worker_threads";
import sharp, { type Metadata, type Sharp } from "sharp";
import { MAX_PHOTO_BYTES, MAX_PHOTO_MB } from "@/lib/photo-rules";

export type ImageKind = "jpeg" | "png" | "webp" | "heic";

/** A problem with the file that the member can fix. The message is shown to them as is. */
export class PhotoFileError extends Error {}

export interface ProcessedPhoto {
  large: Buffer;
  thumb: Buffer;
  /** Size of the large image. */
  width: number;
  height: number;
}

export const LARGE_PX = 1200;
/** Thumbnail width. Very tall photos are capped at 2.5 × this height. */
export const THUMB_PX = 400;
/** Shortest side we accept, after rotating. */
export const MIN_SIDE_PX = 300;
/**
 * HEIC is decoded in memory as raw pixels (4 bytes each), which costs about 14 bytes per pixel at its peak.
 * 25 MP covers iPhone photos (12 MP, or 24 MP on newer models) and keeps the peak near 350 MB.
 */
export const MAX_HEIC_PIXELS = 25_000_000;
const HEIC_TIMEOUT_MS = 60_000;
const MAX_PIXELS = 100_000_000;

const HEIC_BRANDS = new Set(["heic", "heix", "hevc", "hevx", "heim", "heis", "mif1", "msf1"]);
const NOT_HEIC_BRANDS = new Set(["avif", "avis"]);

const ascii = (b: Buffer, start: number, end: number) => b.subarray(start, end).toString("latin1");

/** The real file type, from the first bytes of the file. The file name and the browser's type are ignored. */
export function sniffImageType(b: Buffer): ImageKind | null {
  if (b.length < 16) return null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpeg";
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  if (ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 12) === "WEBP") return "webp";
  if (ascii(b, 4, 8) === "ftyp") {
    const boxSize = b.readUInt32BE(0);
    const major = ascii(b, 8, 12);
    const brands = [major];
    for (let i = 16; i + 4 <= Math.min(boxSize, b.length, 256); i += 4) brands.push(ascii(b, i, i + 4));
    // AVIF uses the same container: only accept files that carry a HEIC brand and are not AVIF.
    if (brands.some((x) => NOT_HEIC_BRANDS.has(x)) && !brands.some((x) => x.startsWith("he"))) return null;
    if (HEIC_BRANDS.has(major) || brands.some((x) => x.startsWith("he") && HEIC_BRANDS.has(x))) return "heic";
  }
  return null;
}

/**
 * The HEIC decoder is a WebAssembly build of libheif whose memory grows to the largest photo it has seen and is
 * never given back. So each HEIC is decoded in a short-lived worker thread: when it exits, all of that memory is
 * freed and the app process stays small. The decoder is loaded from the app folder's node_modules.
 */
const HEIC_WORKER = `
const { parentPort, workerData } = require("node:worker_threads");
const { createRequire } = require("node:module");
const path = require("node:path");
const decode = createRequire(path.join(process.cwd(), "package.json"))("heic-decode");
(async () => {
  try {
    const images = await decode.all({ buffer: workerData.input });
    try {
      const first = images[0];
      if (!first) return parentPort.postMessage({ error: "UNREADABLE" });
      if (first.width * first.height > workerData.maxPixels) return parentPort.postMessage({ error: "TOO_MANY_PIXELS" });
      const { width, height, data } = await first.decode();
      parentPort.postMessage({ width, height, data }, [data.buffer]);
    } finally {
      images.dispose();
    }
  } catch {
    parentPort.postMessage({ error: "UNREADABLE" });
  }
})();
`;

type HeicResult = { width: number; height: number; data: Uint8ClampedArray } | { error: "UNREADABLE" | "TOO_MANY_PIXELS" };

function decodeHeicInWorker(input: Buffer): Promise<HeicResult> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(HEIC_WORKER, { eval: true, workerData: { input, maxPixels: MAX_HEIC_PIXELS } });
    const timer = setTimeout(() => {
      void worker.terminate();
      resolve({ error: "UNREADABLE" });
    }, HEIC_TIMEOUT_MS);
    worker.once("message", (msg: HeicResult) => {
      clearTimeout(timer);
      resolve(msg);
      void worker.terminate();
    });
    worker.once("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

async function heicToSharp(input: Buffer): Promise<Sharp> {
  const result = await decodeHeicInWorker(input);
  if ("error" in result) {
    throw new PhotoFileError(
      result.error === "TOO_MANY_PIXELS"
        ? "This photo has too many pixels. Please choose a smaller photo, or a JPG."
        : "We could not read this HEIC photo. Please try a JPG instead.",
    );
  }
  const { width, height, data } = result;
  return sharp(Buffer.from(data.buffer, data.byteOffset, data.byteLength), { raw: { width, height, channels: 4 } });
}

// Photos are processed one at a time: a 2 GB server should not decode several large photos at once.
let queue: Promise<unknown> = Promise.resolve();
function oneAtATime<T>(task: () => Promise<T>): Promise<T> {
  const run = queue.then(task, task);
  queue = run.catch(() => undefined);
  return run;
}

/** Checks the file and makes the large image and the thumbnail. Throws PhotoFileError for files we refuse. */
export function processPhoto(input: Buffer): Promise<ProcessedPhoto> {
  if (input.length === 0) return Promise.reject(new PhotoFileError("The file is empty."));
  if (input.length > MAX_PHOTO_BYTES) {
    return Promise.reject(new PhotoFileError(`Photos can be up to ${MAX_PHOTO_MB} MB.`));
  }
  const kind = sniffImageType(input);
  if (!kind) return Promise.reject(new PhotoFileError("This file is not a JPG, PNG, WEBP or HEIC photo."));

  return oneAtATime(async () => {
    let source: Sharp;
    if (kind === "heic") {
      source = await heicToSharp(input);
    } else {
      source = sharp(input, { limitInputPixels: MAX_PIXELS, failOn: "error" });
      let meta: Metadata;
      try {
        meta = await source.metadata();
      } catch {
        throw new PhotoFileError("We could not read this photo. The file may be damaged.");
      }
      if (meta.format !== kind) throw new PhotoFileError("This file is not a JPG, PNG, WEBP or HEIC photo.");
    }

    // rotate() with no angle turns the photo upright using its EXIF orientation. Output keeps no metadata.
    const upright = source.rotate();
    try {
      const large = await upright
        .clone()
        .resize({ width: LARGE_PX, height: LARGE_PX, fit: "inside", withoutEnlargement: true })
        .webp({ quality: 82 })
        .toBuffer({ resolveWithObject: true });
      if (Math.min(large.info.width, large.info.height) < MIN_SIDE_PX) {
        throw new PhotoFileError(`This photo is too small. Please use one at least ${MIN_SIDE_PX} × ${MIN_SIDE_PX} pixels.`);
      }
      const thumb = await upright
        .clone()
        .resize({ width: THUMB_PX, height: THUMB_PX * 2.5, fit: "inside", withoutEnlargement: true })
        .webp({ quality: 78 })
        .toBuffer();
      return { large: large.data, thumb, width: large.info.width, height: large.info.height };
    } catch (err) {
      if (err instanceof PhotoFileError) throw err;
      if (err instanceof Error && /pixel limit/i.test(err.message)) {
        throw new PhotoFileError("This photo has too many pixels. Please choose a smaller photo.");
      }
      throw new PhotoFileError("We could not read this photo. The file may be damaged.");
    }
  });
}
