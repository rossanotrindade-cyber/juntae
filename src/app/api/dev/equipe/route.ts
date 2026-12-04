import type { NextRequest } from "next/server";
import { appEnv } from "@/server/auth/otp-adapter";
import { auditLog, staffDirectory, usingDatabase } from "@/server/context";
import { isStaffRole } from "@/server/admin/staff";
import { json, readJson, sameOrigin } from "@/server/http";
import { requireUser } from "@/server/session";

/**
 * FERRAMENTA DE DESENVOLVIMENTO: concede a si mesmo um papel de equipe para testar o admin.
 * 404 em produção e em qualquer ambiente com banco (site publicado), a menos que ALLOW_DEV_STAFF=1.
 * No site publicado, o primeiro admin vem de BOOTSTRAP_ADMIN_PHONES (ver bootstrap.ts).
 */
export async function POST(req: NextRequest) {
  if (appEnv() === "production" || (usingDatabase() && process.env.ALLOW_DEV_STAFF !== "1")) return json({ error: "not_found" }, 404);
  if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);
  const u = await requireUser(req);
  if (!u.ok) return u.response;
  const body = await readJson<{ role?: string | null }>(req);
  if (body?.role === null) { (await staffDirectory().revoke(u.profile.id)); return u.finish(json({ role: null })); }
  if (!isStaffRole(body?.role)) return u.finish(json({ error: "invalid_request" }, 400));
  await staffDirectory().grant(u.profile.id, body.role, "dev-tool");
  await auditLog().record({ actor: `user:${u.profile.id}`, action: "staff.granted.dev", entity: "staff", entityId: u.profile.id, details: { role: body.role } });
  return u.finish(json({ role: body.role, dev: true }));
}
