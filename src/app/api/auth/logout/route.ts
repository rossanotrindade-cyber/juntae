import type { NextRequest } from "next/server";
import { authService } from "@/server/auth/service";
import { clearSessionCookie, json, sameOrigin, sessionToken } from "@/server/http";

export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);
  await authService().logout(sessionToken(req));
  const res = json({ status: "signed_out" });
  clearSessionCookie(res);
  return res;
}
