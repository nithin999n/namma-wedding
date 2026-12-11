/**
 * Builds every derived logo/icon file from the client's logo pack in public/brand/.
 *   npm run brand:assets
 * Re-run after the client sends an updated logo pack (same filenames).
 *
 * Sources (supplied by the client, do not edit):
 *   namma-wedding-logo.png            stacked logo, maroon wordmark (light backgrounds)
 *   namma-wedding-logo-light-text.png stacked logo, ivory wordmark (dark / maroon backgrounds)
 *   namma-wedding-icon.png            icon only, transparent
 *
 * Outputs:
 *   public/brand/logo-horizontal(.png|-light.png)  icon + wordmark side by side, for the navbar
 *   public/brand/logo-stacked(.png|-light.png)     trimmed stacked logo, for footer / auth / 404
 *   public/brand/email-logo-light.png              OTP email header (on maroon)
 *   public/brand/og-logo-light.png                 used by app/opengraph-image.tsx
 *   public/brand/icon-192.png, icon-512.png, icon-maskable-512.png   web app manifest
 *   app/icon.png, app/apple-icon.png, app/favicon.ico
 */
import sharp from "sharp";
import { writeFile } from "node:fs/promises";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const brand = (f) => path.join(root, "public", "brand", f);
const app = (f) => path.join(root, "app", f);

const SRC_LOGO = brand("namma-wedding-logo.png");
const SRC_LOGO_LIGHT = brand("namma-wedding-logo-light-text.png");
const SRC_ICON = brand("namma-wedding-icon.png");

/** Sampled from the logo files (see app/globals.css). */
const IVORY = "#fbf7f0";

/** Palette PNG: the logo is two flat colours plus anti-aliasing, so 256 colours is visually lossless. */
const PNG_OUT = { palette: true, quality: 95, effort: 10, compressionLevel: 9 };

const TRANSPARENT = { r: 0, g: 0, b: 0, alpha: 0 };

/** Row ranges (in the 594×480 stacked logo) of the icon and of "Nammawedding / MATRIMONY". */
const ICON_ROWS = { top: 0, height: 345 };
const WORD_ROWS = { top: 345, height: 135 };

async function crop(src, rows) {
  const meta = await sharp(src).metadata();
  return sharp(src)
    .extract({ left: 0, top: rows.top, width: meta.width, height: rows.height })
    .png()
    .toBuffer()
    .then((b) => sharp(b).trim({ threshold: 1 }).png().toBuffer({ resolveWithObject: true }));
}

/** Icon on the left, wordmark block vertically centred on the right. */
async function horizontalLockup(src, out, height = 132) {
  const icon = await crop(src, ICON_ROWS);
  const word = await crop(src, WORD_ROWS);
  const iconBuf = await sharp(icon.data).resize({ height }).png().toBuffer({ resolveWithObject: true });
  const wordHeight = Math.round(height * 0.6);
  const wordBuf = await sharp(word.data).resize({ height: wordHeight }).png().toBuffer({ resolveWithObject: true });
  const gap = Math.round(height * 0.16);
  const width = iconBuf.info.width + gap + wordBuf.info.width;
  await sharp({ create: { width, height, channels: 4, background: TRANSPARENT } })
    .composite([
      { input: iconBuf.data, left: 0, top: 0 },
      { input: wordBuf.data, left: iconBuf.info.width + gap, top: Math.round((height - wordHeight) / 2) },
    ])
    .png(PNG_OUT)
    .toFile(out);
  return { width, height };
}

/** Square icon, trimmed, with `pad` (0–0.5) of the side left empty around it. */
async function squareIcon(size, { pad = 0.06, background = TRANSPARENT } = {}) {
  const trimmed = await sharp(SRC_ICON).trim({ threshold: 1 }).png().toBuffer();
  const inner = Math.round(size * (1 - pad * 2));
  const fitted = await sharp(trimmed)
    .resize({ width: inner, height: inner, fit: "contain", background: TRANSPARENT })
    .png()
    .toBuffer();
  return sharp({ create: { width: size, height: size, channels: 4, background } })
    .composite([{ input: fitted, gravity: "center" }])
    .png(PNG_OUT)
    .toBuffer();
}

/** ICO container holding PNG images (supported by every current browser). */
function ico(images) {
  const header = Buffer.alloc(6 + images.length * 16);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = header.length;
  images.forEach(({ size, data }, i) => {
    const e = 6 + i * 16;
    header.writeUInt8(size >= 256 ? 0 : size, e);
    header.writeUInt8(size >= 256 ? 0 : size, e + 1);
    header.writeUInt16LE(1, e + 4);
    header.writeUInt16LE(32, e + 6);
    header.writeUInt32LE(data.length, e + 8);
    header.writeUInt32LE(offset, e + 12);
    offset += data.length;
  });
  return Buffer.concat([header, ...images.map((i) => i.data)]);
}

async function main() {
  const dark = await horizontalLockup(SRC_LOGO, brand("logo-horizontal.png"));
  await horizontalLockup(SRC_LOGO_LIGHT, brand("logo-horizontal-light.png"));
  console.log(`✔ logo-horizontal(.png|-light.png) ${dark.width}×${dark.height}`);

  // Stacked logo, trimmed and pre-sized (shown up to ~150px tall, so 320px covers 2x screens).
  for (const [src, out] of [
    [SRC_LOGO, "logo-stacked.png"],
    [SRC_LOGO_LIGHT, "logo-stacked-light.png"],
  ]) {
    await sharp(src).trim({ threshold: 1 }).resize({ height: 320 }).png(PNG_OUT).toFile(brand(out));
  }
  const stacked = await sharp(brand("logo-stacked.png")).metadata();
  console.log(`✔ logo-stacked(.png|-light.png) ${stacked.width}×${stacked.height}`);

  await sharp(SRC_LOGO_LIGHT).trim({ threshold: 1 }).resize({ width: 360 }).png(PNG_OUT).toFile(brand("email-logo-light.png"));
  await sharp(SRC_LOGO_LIGHT).trim({ threshold: 1 }).resize({ height: 420 }).png(PNG_OUT).toFile(brand("og-logo-light.png"));
  console.log("✔ email-logo-light.png, og-logo-light.png");

  await writeFile(brand("icon-192.png"), await squareIcon(192));
  await writeFile(brand("icon-512.png"), await squareIcon(512));
  // Maskable icons get cropped to a circle/squircle by Android: keep the art inside the 80% safe zone.
  await writeFile(brand("icon-maskable-512.png"), await squareIcon(512, { pad: 0.16, background: IVORY }));
  // Tab icon for browsers that prefer PNG over favicon.ico; 192px keeps it light.
  await writeFile(app("icon.png"), await squareIcon(192));
  // iOS fills transparency with black, so the home-screen icon gets an ivory background.
  await writeFile(app("apple-icon.png"), await squareIcon(180, { pad: 0.12, background: IVORY }));
  await writeFile(
    app("favicon.ico"),
    ico(await Promise.all([16, 32, 48].map(async (size) => ({ size, data: await squareIcon(size, { pad: 0.02 }) })))),
  );
  console.log("✔ icon-192/512/maskable, app/icon.png, app/apple-icon.png, app/favicon.ico");
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
