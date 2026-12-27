import "server-only";
import type { NextRequest } from "next/server";
import { getClientIp } from "@/server/http";

export interface RequestInfo {
  ip: string;
  /** "Chrome on Android" */
  device: string;
}

/** A short, readable name for a browser from its User-Agent. Only for people to recognise a login, never for checks. */
export function describeDevice(ua: string | null): string {
  if (!ua) return "Unknown device";
  const browser = /Edg(e|A|iOS)?\//.test(ua) ? "Edge"
    : /OPR\/|Opera/.test(ua) ? "Opera"
    : /SamsungBrowser/.test(ua) ? "Samsung Internet"
    : /Firefox|FxiOS/.test(ua) ? "Firefox"
    : /Chrome|CriOS/.test(ua) ? "Chrome"
    : /Safari/.test(ua) ? "Safari"
    : "Another app";
  const os = /iPhone/.test(ua) ? "iPhone"
    : /iPad/.test(ua) ? "iPad"
    : /Android/.test(ua) ? "Android"
    : /Windows/.test(ua) ? "Windows"
    : /Mac OS X/.test(ua) ? "Mac"
    : /Linux/.test(ua) ? "Linux"
    : null;
  return os ? `${browser} on ${os}` : browser;
}

export function requestInfo(req: NextRequest): RequestInfo {
  return { ip: getClientIp(req).slice(0, 64), device: describeDevice(req.headers.get("user-agent")).slice(0, 120) };
}
