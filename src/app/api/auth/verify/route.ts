import type { NextRequest } from "next/server";
import { authService } from "@/server/auth/service";
import { json, readJson, sameOrigin, setSessionCookie } from "@/server/http";
import { maybeBootstrapAdmin } from "@/server/admin/bootstrap";

export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);
  const body = await readJson<{ phone?: string; code?: string }>(req);
  if (!body?.phone || !body.code) return json({ error: "invalid_request", message: "Informe o código" }, 400);
  const r = await authService().verify(body.phone, body.code, req.headers.get("user-agent") ?? undefined);
  if (!r.ok) return json({ error: r.code, message: r.message }, r.status);
  if (r.kind === "signup") return json({ status: "signup_required", ticket: r.ticket });
  await maybeBootstrapAdmin(r.profile);
  const res = json({ status: "signed_in", user: { name: r.profile.name } });
  setSessionCookie(res, r.token);
  return res;
}
