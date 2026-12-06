import { cookies } from "next/headers";
import { forbidden, redirect } from "next/navigation";
import { authService } from "@/server/auth/service";
import { AUTH_POLICY } from "@/server/auth/policy";
import { staffDirectory } from "@/server/context";
import { MFA_COOKIE, mfaSatisfied } from "@/server/mfa/service";
import { can, type Permission, type StaffRole } from "./staff";

/**
 * Guarda das páginas do admin (renderização no servidor): sem papel/permissão → 403;
 * sem segundo fator confirmado nesta sessão → página de confirmação do autenticador.
 */
export async function staffPageGuard(perm?: Permission, opts: { skipMfa?: boolean } = {}): Promise<{ userId: string; name: string; role: StaffRole }> {
  const jar = await cookies();
  const token = jar.get(AUTH_POLICY.session.cookieName)?.value;
  const profile = await authService().peek(token);
  const role = profile ? await staffDirectory().roleOf(profile.id) : null;
  if (!profile || !role || (perm && !can(role, perm))) forbidden();
  if (!opts.skipMfa && !(await mfaSatisfied(profile.id, token, jar.get(MFA_COOKIE)?.value))) redirect("/admin/seguranca");
  return { userId: profile.id, name: profile.name, role };
}
