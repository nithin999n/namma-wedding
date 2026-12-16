import type { NextRequest } from "next/server";
import { route } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { exportMyData } from "@/server/services/account.service";

/** GET /api/v1/me/export — download everything we hold about you, as a JSON file. */
export const GET = route(async (req: NextRequest) => {
  const user = await requireUser(req);
  const data = await exportMyData(user);
  const day = new Date().toISOString().slice(0, 10);
  return new Response(JSON.stringify(data, null, 2), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="nammawedding-my-data-${day}.json"`,
      "Cache-Control": "no-store",
    },
  });
});
