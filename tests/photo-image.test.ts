/** Unit tests: photo checks and processing, and local storage. Run with `npm test`. */
import { after, describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { LARGE_PX, PhotoFileError, THUMB_PX, processPhoto, sniffImageType } from "../src/server/photos/image";
import { LocalStorageProvider } from "../src/server/providers/storage/local";
import { photoFileProblem } from "../src/lib/photo-rules";
import * as fx from "./fixtures";

async function rejects(input: Buffer, pattern: RegExp) {
  await assert.rejects(processPhoto(input), (err: unknown) => {
    assert.ok(err instanceof PhotoFileError, `expected PhotoFileError, got ${String(err)}`);
    assert.match(err.message, pattern);
    return true;
  });
}

async function assertCleanWebp(buf: Buffer) {
  assert.equal(sniffImageType(buf), "webp");
  const meta = await sharp(buf).metadata();
  assert.equal(meta.format, "webp");
  assert.equal(meta.exif, undefined, "EXIF must be removed");
  assert.equal(meta.xmp, undefined, "XMP must be removed");
  assert.equal(meta.orientation, undefined, "no orientation tag left");
  assert.ok(!buf.includes(fx.EXIF_MARKER), "marker text must not survive");
  return meta;
}

describe("sniffImageType: the real type from the file contents", () => {
  it("recognises JPEG, PNG, WEBP", async () => {
    assert.equal(sniffImageType(await fx.jpegWithGps()), "jpeg");
    assert.equal(sniffImageType(await fx.png()), "png");
    assert.equal(sniffImageType(await fx.webp()), "webp");
  });
  it("refuses other files, whatever they are called", async () => {
    assert.equal(sniffImageType(fx.textFile()), null);
    assert.equal(sniffImageType(await fx.gif()), null);
    assert.equal(sniffImageType(await fx.avif()), null, "AVIF shares HEIC's container but is not allowed");
    assert.equal(sniffImageType(Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'></svg>")), null);
  });
  it("recognises HEIC", async (t) => {
    const heic = await fx.heicSample();
    if (!heic) return t.skip("HEIC sample could not be downloaded (offline)");
    assert.equal(sniffImageType(heic), "heic");
  });
});

describe("processPhoto", () => {
  it("JPEG: turns it upright, resizes, and removes EXIF and GPS", async () => {
    const out = await processPhoto(await fx.jpegWithGps(1600, 1000));
    // EXIF orientation 6 = rotate 90°: the 1600×1000 landscape becomes portrait.
    assert.ok(out.height > out.width, `expected portrait, got ${out.width}×${out.height}`);
    assert.equal(Math.max(out.width, out.height), LARGE_PX);
    const large = await assertCleanWebp(out.large);
    assert.equal(large.width, out.width);
    const thumb = await assertCleanWebp(out.thumb);
    assert.equal(thumb.width, THUMB_PX);
  });

  it("PNG and WEBP are converted to WebP", async () => {
    for (const input of [await fx.png(), await fx.webp()]) {
      const out = await processPhoto(input);
      await assertCleanWebp(out.large);
      await assertCleanWebp(out.thumb);
      assert.deepEqual([out.width, out.height], [900, 1200], "smaller than 1200px: never enlarged");
    }
  });

  it("HEIC (iPhone) is decoded and converted", async (t) => {
    const heic = await fx.heicSample();
    if (!heic) return t.skip("HEIC sample could not be downloaded (offline)");
    const out = await processPhoto(heic);
    assert.deepEqual([out.width, out.height], [1200, 801]);
    await assertCleanWebp(out.large);
    await assertCleanWebp(out.thumb);
  });

  it("HEIC over 25 megapixels is refused, and decoding leaves no memory behind", async (t) => {
    const huge = await fx.heicHuge();
    if (!huge) return t.skip("HEIC sample could not be downloaded (offline)");
    const before = process.memoryUsage().rss;
    await rejects(huge, /too many pixels/);
    const heic = await fx.heicSample();
    if (heic) for (let i = 0; i < 3; i++) await processPhoto(heic);
    const grown = (process.memoryUsage().rss - before) / 1e6;
    // The decoder runs in a worker that exits, so the app process does not keep its memory.
    assert.ok(grown < 150, `process grew by ${Math.round(grown)} MB`);
  });

  it("refuses files that are not allowed photos", async () => {
    await rejects(fx.textFile(), /not a JPG, PNG, WEBP or HEIC/);
    await rejects(await fx.gif(), /not a JPG, PNG, WEBP or HEIC/);
    await rejects(await fx.avif(), /not a JPG, PNG, WEBP or HEIC/);
    await rejects(fx.brokenJpeg(), /could not read/);
    await rejects(Buffer.alloc(0), /empty/);
  });

  it("refuses files over 5 MB and photos that are too small", async () => {
    await rejects(fx.oversized(), /up to 5 MB/);
    await rejects(await fx.tinyJpeg(), /too small/);
  });

  it("processes several uploads at once without mixing them up", async () => {
    const [a, b] = await Promise.all([processPhoto(await fx.png(600, 900)), processPhoto(await fx.webp(1000, 700))]);
    assert.deepEqual([a.width, a.height], [600, 900]);
    assert.deepEqual([b.width, b.height], [1000, 700]);
  });
});

describe("photoFileProblem (browser pre-check)", () => {
  it("accepts the allowed types and refuses the rest", () => {
    assert.equal(photoFileProblem({ name: "me.JPG", type: "image/jpeg", size: 1000 }), null);
    assert.equal(photoFileProblem({ name: "IMG_1.HEIC", type: "", size: 1000 }), null, "some browsers give HEIC no type");
    assert.match(photoFileProblem({ name: "a.gif", type: "image/gif", size: 1000 }) ?? "", /not a JPG/);
    assert.match(photoFileProblem({ name: "a.jpg", type: "image/jpeg", size: 6 * 1024 * 1024 }) ?? "", /larger than 5 MB/);
  });
});

describe("LocalStorageProvider", () => {
  let dir = "";
  after(async () => {
    if (dir) await rm(dir, { recursive: true, force: true });
  });

  it("stores, reads and deletes files under the upload folder", async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), "nw-storage-"));
    const storage = new LocalStorageProvider(dir);
    await storage.put("photos/ab/abcdef0123.lg.webp", Buffer.from("x"));
    assert.equal((await storage.get("photos/ab/abcdef0123.lg.webp"))?.toString(), "x");
    assert.deepEqual(await readdir(path.join(dir, "photos", "ab")), ["abcdef0123.lg.webp"], "no temporary files left behind");
    await storage.delete("photos/ab/abcdef0123.lg.webp");
    assert.equal(await storage.get("photos/ab/abcdef0123.lg.webp"), null);
    await storage.delete("photos/ab/abcdef0123.lg.webp"); // deleting twice is fine
  });

  it("refuses keys that could reach outside the upload folder", async () => {
    const storage = new LocalStorageProvider(dir || os.tmpdir());
    for (const key of ["../secret", "photos/../../etc/passwd", "/etc/passwd", "photos\\..\\x", "PHOTOS/A", ""]) {
      await assert.rejects(storage.get(key), /Invalid storage key/, key);
    }
  });
});
