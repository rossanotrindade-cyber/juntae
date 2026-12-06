import type { NextRequest } from "next/server";
import { auditLog, staffDirectory } from "@/server/context";
import { authService } from "@/server/auth/service";
import { maskPhone } from "@/server/auth/phone";
import { json, readJson, sameOrigin, sessionToken } from "@/server/http";
import { requireUser } from "@/server/session";
import { checkMfaCode, makeProof, mfaRequired, mfaSatisfied, mfaStatus, proofCookieOf, setProofCookie, startEnrollment } from "@/server/mfa/service";

/** Segundo fator da equipe: estado, cadastro do autenticador e confirmação do código. Só membros da equipe. */
async function staffUser(req: NextRequest) {
  const u = await requireUser(req);
  if (!u.ok) return u;
  const role = await staffDirectory().roleOf(u.profile.id);
  if (!role) return { ok: false as const, response: u.finish(json({ error: "forbidden", message: "Acesso restrito à equipe autorizada" }, 403)) };
  return { ...u, role };
}

export async function GET(req: NextRequest) {
  const u = await staffUser(req);
  if (!u.ok) return u.response;
  const st = await mfaStatus(u.profile.id);
  return u.finish(json({ ...st, required: mfaRequired(), verified: await mfaSatisfied(u.profile.id, sessionToken(req), proofCookieOf(req)) }));
}

export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);
  const u = await staffUser(req);
  if (!u.ok) return u.response;
  const body = await readJson<{ action?: string; code?: string }>(req);
  const audit = (action: string) => auditLog().record({ actor: `user:${u.profile.id}`, action, entity: "staff_mfa", entityId: u.profile.id });

  if (body?.action === "iniciar") {
    const r = await startEnrollment(u.profile.id, maskPhone(u.profile.phoneE164));
    if (!r.ok) return u.finish(json({ error: r.code, message: r.message }, r.status));
    await audit("mfa.enrollment_started");
    return u.finish(json({ secret: r.secret, uri: r.uri }));
  }
  if (body?.action === "confirmar") {
    const r = await checkMfaCode(u.profile.id, String(body.code ?? ""));
    if (!r.ok) {
      if (r.code === "wrong_code" || r.code === "too_many_attempts") await audit("mfa.failed");
      return u.finish(json({ error: r.code, message: r.message }, r.status));
    }
    const family = await authService().currentFamily(sessionToken(req));
    if (!family) return u.finish(json({ error: "no_session" }, 401));
    await audit(r.activated ? "mfa.enabled" : "mfa.verified");
    const res = u.finish(json({ status: r.activated ? "enabled" : "verified" }));
    setProofCookie(res, makeProof(u.profile.id, family));
    return res;
  }
  return u.finish(json({ error: "invalid_action" }, 400));
}
