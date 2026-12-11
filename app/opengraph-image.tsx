import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";

export const alt = "Nammawedding — Karnataka's trusted matrimony";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// Read once at module scope (not per request) so the card stays statically generated.
const logoData = await readFile(path.join(process.cwd(), "public", "brand", "og-logo-light.png"), "base64");
const logoSrc = `data:image/png;base64,${logoData}`;

/** Social share card (also used for Twitter/X via the root metadata). Logo from `npm run brand:assets`. */
export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          gap: 64,
          padding: "0 80px",
          background: "linear-gradient(135deg, #790f28 0%, #4f0a1a 100%)",
          color: "#fdf8ef",
          position: "relative",
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- ImageResponse renders plain <img> only */}
        <img src={logoSrc} width={395} height={315} alt="" />
        <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
          <div style={{ fontSize: 64, fontWeight: 700, lineHeight: 1.08 }}>Find your life partner, the Namma way.</div>
          <div style={{ marginTop: 28, fontSize: 28, color: "#e8d7a6" }}>
            Kannada matrimony · Every profile reviewed · Privacy first
          </div>
        </div>
        <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 14, background: "#c8a545" }} />
      </div>
    ),
    size,
  );
}
