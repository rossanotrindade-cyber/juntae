import type { NextRequest, NextResponse } from "next/server";
import { authService, type Profile } from "./auth/service";
import { json, sessionToken, setSessionCookie } from "./http";
import { staffDirectory } from "./context";
import { can, type Permission, type StaffRole } from "./admin/staff";
import type { Actor } from "./chat/service";

/** Exige sessão válida. Devolve o perfil e uma função para anexar o token rotacionado à resposta. */
export async function requireUser(req: NextRequest): Promise<
  | { ok: true; profile: Profile; finish: (res: NextResponse) => NextResponse }
  | { ok: false; response: NextResponse }> {
  const r = await authService().authenticate(sessionToken(req));
  if (!r.ok) return { ok: false, response: json({ error: "auth_required", message: "Entre para continuar" }, 401) };
  return {
    ok: true,
    profile: r.profile,
    finish: (res) => { if (r.rotatedToken) setSessionCookie(res, r.rotatedToken); return res; },
  };
}

/** Exige sessão + papel de equipe com a permissão pedida. Sem papel: 403 (nunca só na interface). */
export async function requireStaff(req: NextRequest, perm: Permission): Promise<
  | { ok: true; profile: Profile; role: StaffRole; finish: (res: NextResponse) => NextResponse }
  | { ok: false; response: NextResponse }> {
  const u = await requireUser(req);
  if (!u.ok) return u;
  const role = await staffDirectory().roleOf(u.profile.id);
  if (!can(role, perm)) return { ok: false, response: u.finish(json({ error: "forbidden", message: "Acesso restrito à equipe autorizada" }, 403)) };
  return { ...u, role: role! };
}

/** Papel de chat do usuário atual. */
export async function chatActor(profile: Profile): Promise<Actor> {
  const role = await staffDirectory().roleOf(profile.id);
  return { userId: profile.id, agent: can(role, "support.queue"), supervisor: can(role, "support.supervise") };
}

/** Plano efetivo para recursos pagos: visitante = free. */
export async function optionalPlan(req: NextRequest): Promise<"free" | "plus"> {
  const r = await authService().authenticate(sessionToken(req));
  return r.ok ? r.profile.plan : "free";
}
