import { cookies } from "next/headers";
import { forbidden } from "next/navigation";
import { authService } from "@/server/auth/service";
import { AUTH_POLICY } from "@/server/auth/policy";
import { staffDirectory } from "@/server/context";
import { can, type Permission, type StaffRole } from "./staff";

/** Guarda das páginas do admin (renderização no servidor): sem papel/permissão → 403. */
export async function staffPageGuard(perm?: Permission): Promise<{ userId: string; name: string; role: StaffRole }> {
  const token = (await cookies()).get(AUTH_POLICY.session.cookieName)?.value;
  const profile = await authService().peek(token);
  const role = profile ? await staffDirectory().roleOf(profile.id) : null;
  if (!profile || !role || (perm && !can(role, perm))) forbidden();
  return { userId: profile.id, name: profile.name, role };
}
