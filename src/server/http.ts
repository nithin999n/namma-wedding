import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { ErrorCode, type ApiError, type ApiResponse } from "@/lib/api-types";

/** A failure the client is allowed to see. Anything else becomes a generic 500. */
export class AppError extends Error {
  constructor(
    public readonly code: ErrorCode,
    message: string,
    public readonly status: number,
    public readonly extra: Pick<ApiError, "fields" | "retryAfter"> = {},
  ) {
    super(message);
    this.name = "AppError";
  }
}

export function ok<T>(data: T, init?: { status?: number }): NextResponse<ApiResponse<T>> {
  return NextResponse.json({ success: true, data, error: null }, { status: init?.status ?? 200 });
}

export function fail(error: ApiError, status: number): NextResponse<ApiResponse<never>> {
  const res = NextResponse.json<ApiResponse<never>>(
    { success: false, data: null, error },
    { status },
  );
  if (error.retryAfter) res.headers.set("Retry-After", String(error.retryAfter));
  res.headers.set("Cache-Control", "no-store");
  return res;
}

export function zodFields(error: z.ZodError): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "_";
    fields[key] ??= issue.message;
  }
  return fields;
}

/** Parse and validate a JSON body. Requiring application/json also blocks cross-site HTML form posts. */
export async function parseJson<S extends z.ZodType>(req: NextRequest, schema: S): Promise<z.infer<S>> {
  const type = req.headers.get("content-type") ?? "";
  if (!type.toLowerCase().includes("application/json")) {
    throw new AppError(ErrorCode.UNSUPPORTED_MEDIA_TYPE, "Expected a JSON body.", 415);
  }
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    throw new AppError(ErrorCode.VALIDATION_ERROR, "Request body is not valid JSON.", 400);
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw new AppError(ErrorCode.VALIDATION_ERROR, "Please check the highlighted fields.", 400, {
      fields: zodFields(parsed.error),
    });
  }
  return parsed.data;
}

/** Client IP as seen by Nginx (X-Forwarded-For / X-Real-IP). */
export function getClientIp(req: NextRequest): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]!.trim();
  return req.headers.get("x-real-ip")?.trim() || "unknown";
}

type Handler<C> = (req: NextRequest, ctx: C) => Promise<Response>;

/** Wraps a route handler so every error leaves in the `{ success, data, error }` shape. */
export function route<C = unknown>(handler: Handler<C>): Handler<C> {
  return async (req, ctx) => {
    try {
      return await handler(req, ctx);
    } catch (err) {
      unstable_rethrow(err); // let Next's own control-flow signals (prerender bail-out, redirect…) through
      if (err instanceof AppError) {
        return fail({ code: err.code, message: err.message, ...err.extra }, err.status);
      }
      console.error(`[api] ${req.method} ${req.nextUrl.pathname} failed:`, err);
      return fail({ code: ErrorCode.INTERNAL_ERROR, message: "Something went wrong. Please try again." }, 500);
    }
  };
}
