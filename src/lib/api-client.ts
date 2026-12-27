import { FRESH_CODE_HEADER } from "@/lib/admin-rules";
import { ErrorCode, type ApiResponse } from "@/lib/api-types";

/** Browser-side JSON client for /api/v1. Never throws; always returns the API envelope. */
export async function apiRequest<T>(
  path: string,
  init: { method?: "GET" | "POST" | "PATCH" | "DELETE"; body?: unknown; /** Fresh authenticator code, for sensitive admin actions. */ code?: string } = {},
): Promise<ApiResponse<T>> {
  try {
    const res = await fetch(`/api/v1${path}`, {
      method: init.method ?? "POST",
      headers: {
        ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(init.code !== undefined ? { [FRESH_CODE_HEADER]: init.code } : {}),
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      credentials: "same-origin",
      cache: "no-store",
    });
    return (await res.json()) as ApiResponse<T>;
  } catch {
    return {
      success: false,
      data: null,
      error: { code: ErrorCode.INTERNAL_ERROR, message: "Network error. Please check your connection and try again." },
    };
  }
}

export const apiPost = <T>(path: string, body: unknown = {}) => apiRequest<T>(path, { method: "POST", body });
