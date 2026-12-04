import type { NextRequest } from "next/server";
import { appEnv } from "@/server/auth/otp-adapter";
import { auditLog, staffDirectory } from "@/server/context";
import { isStaffRole } from "@/server/admin/staff";
import { json, readJson, sameOrigin } from "@/server/http";
import { requireUser } from "@/server/session";

/** FERRAMENTA DE DESENVOLVIMENTO: concede a si mesmo um papel de equipe para testar o admin. 404 em produção. */
export async function POST(req: NextRequest) {
  if (appEnv() === "production") return json({ error: "not_found" }, 404);
  if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);
  const u = requireUser(req);
  if (!u.ok) return u.response;
  const body = await readJson<{ role?: string | null }>(req);
  if (body?.role === null) { staffDirectory().revoke(u.profile.id); return u.finish(json({ role: null })); }
  if (!isStaffRole(body?.role)) return u.finish(json({ error: "invalid_request" }, 400));
  staffDirectory().grant(u.profile.id, body.role, "dev-tool");
  auditLog().record({ actor: `user:${u.profile.id}`, action: "staff.granted.dev", entity: "staff", entityId: u.profile.id, details: { role: body.role } });
  return u.finish(json({ role: body.role, dev: true }));
}
