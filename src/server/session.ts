import type { NextRequest, NextResponse } from "next/server";
import { authService, type Profile } from "./auth/service";
import { json, sessionToken, setSessionCookie } from "./http";

/** Exige sessão válida. Devolve o perfil e uma função para anexar o token rotacionado à resposta. */
export function requireUser(req: NextRequest):
  | { ok: true; profile: Profile; finish: (res: NextResponse) => NextResponse }
  | { ok: false; response: NextResponse } {
  const r = authService().authenticate(sessionToken(req));
  if (!r.ok) return { ok: false, response: json({ error: "auth_required", message: "Entre para continuar" }, 401) };
  return {
    ok: true,
    profile: r.profile,
    finish: (res) => { if (r.rotatedToken) setSessionCookie(res, r.rotatedToken); return res; },
  };
}

/** Plano efetivo para recursos pagos: visitante = free. */
export function optionalPlan(req: NextRequest): "free" | "plus" {
  const r = authService().authenticate(sessionToken(req));
  return r.ok ? r.profile.plan : "free";
}
