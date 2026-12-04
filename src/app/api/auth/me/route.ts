import type { NextRequest } from "next/server";
import { authService } from "@/server/auth/service";
import { maskPhone } from "@/server/auth/phone";
import { maybeBootstrapAdmin } from "@/server/admin/bootstrap";
import { clearSessionCookie, json, sessionToken, setSessionCookie } from "@/server/http";

/** Sessão atual. Rotaciona o token quando necessário (sem pedir código). */
export async function GET(req: NextRequest) {
  const r = await authService().authenticate(sessionToken(req));
  if (!r.ok) {
    const res = json({ authenticated: false, error: r.code }, r.code === "no_session" ? 200 : 401);
    if (r.code !== "no_session") clearSessionCookie(res);
    return res;
  }
  const p = r.profile;
  await maybeBootstrapAdmin(p); // sessão aberta antes da variável existir também vira admin
  const res = json({
    authenticated: true,
    user: { name: p.name, phone: maskPhone(p.phoneE164), plan: p.plan, marketing: p.marketingConsent.granted, termsVersion: p.termsVersion },
  });
  if (r.rotatedToken) setSessionCookie(res, r.rotatedToken);
  return res;
}
