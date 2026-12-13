/** Test images, made on the fly with sharp (no real people's photos in the repo). */
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";

/** Text that must never survive processing (it sits in the EXIF Copyright field next to the GPS position). */
export const EXIF_MARKER = "MARKER-OWNER-SECRET";

const solid = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: { r: 136, g: 34, b: 51 } } });

/** A landscape JPEG whose EXIF says "rotate 90°", with a GPS position and a marker text. */
export function jpegWithGps(width = 1600, height = 1000): Promise<Buffer> {
  return solid(width, height)
    .jpeg({ quality: 90 })
    .withExif({
      IFD0: { Copyright: EXIF_MARKER, Make: "TestPhone" },
      IFD3: { GPSLatitudeRef: "N", GPSLatitude: "15/1 21/1 0/1", GPSLongitudeRef: "E", GPSLongitude: "75/1 7/1 0/1" },
    })
    .withMetadata({ orientation: 6 })
    .toBuffer();
}

export const png = (width = 900, height = 1200) => solid(width, height).png().toBuffer();
export const webp = (width = 900, height = 1200) => solid(width, height).webp().toBuffer();
export const gif = () => solid(400, 400).gif().toBuffer();
export const avif = () => solid(400, 400).avif().toBuffer();
export const tinyJpeg = () => solid(200, 200).jpeg().toBuffer();

/** A file that is not an image at all, whatever its name says. */
export const textFile = () => Buffer.from("This is not a photo, even if it is called photo.jpg\n".repeat(20));

/** Starts like a JPEG but the rest is garbage. */
export const brokenJpeg = () => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(4000, 7)]);

/** A JPEG-looking file just over the 5 MB limit. */
export const oversized = () => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(5 * 1024 * 1024 + 10, 1)]);

async function download(name: string, url: string): Promise<Buffer | null> {
  const dir = path.join(os.tmpdir(), "nammawedding-test-fixtures");
  const file = path.join(dir, name);
  if (existsSync(file)) return readFile(file);
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const data = Buffer.from(await res.arrayBuffer());
    await mkdir(dir, { recursive: true });
    await writeFile(file, data);
    return data;
  } catch {
    return null;
  }
}

// Real HEIC (iPhone format) photos. HEIC cannot be created with the tools in this repo, so public samples are
// downloaded once and cached in the system temp folder. They return null when offline (those tests are skipped).

/** 1280×854: libheif's own example image. */
export const heicSample = () => download("libheif-example.heic", "https://raw.githubusercontent.com/strukturag/libheif/master/examples/example.heic");

/** 45 megapixels (CC0, from the HEIF reference project): over the HEIC pixel limit. */
export const heicHuge = () => download("cc0-sample.heic", "https://raw.githubusercontent.com/nokiatech/heif/gh-pages/content/cc0/3B_HEIC_SDR.heic");
