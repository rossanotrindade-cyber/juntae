import type { NextRequest } from "next/server";
import { authService } from "@/server/auth/service";
import { maskPhone } from "@/server/auth/phone";
import { auditLog } from "@/server/context";
import { clientIp, json, readJson, sameOrigin, setSessionCookie } from "@/server/http";
import { requireUser } from "@/server/session";

/** Troca de número pelo titular logado: código no número NOVO; ao confirmar, as outras sessões são encerradas. */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);
  const u = await requireUser(req);
  if (!u.ok) return u.response;
  const body = await readJson<{ step?: string; phone?: string; code?: string }>(req);
  const auth = authService();
  if (body?.step === "codigo") {
    const r = await auth.startPhoneChange(u.profile.id, String(body.phone ?? ""), clientIp(req));
    if (!r.ok) return u.finish(json({ error: r.code, message: r.message }, r.status));
    return u.finish(json({ status: "sent", masked: r.masked, ...(r.devCode ? { devCode: r.devCode } : {}) }));
  }
  if (body?.step === "confirmar") {
    const r = await auth.confirmPhoneChange(u.profile.id, String(body.phone ?? ""), String(body.code ?? ""), req.headers.get("user-agent") ?? undefined);
    if (!r.ok) return u.finish(json({ error: r.code, message: r.message }, r.status));
    await auditLog().record({ actor: "user:self", action: "user.phone_changed", entity: "profile", entityId: u.profile.id });
    const res = json({ status: "changed", phone: maskPhone(r.profile.phoneE164) });
    setSessionCookie(res, r.token);
    return res;
  }
  return u.finish(json({ error: "invalid_step" }, 400));
}
