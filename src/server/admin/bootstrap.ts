/**
 * Primeiro administrador do site publicado. Os telefones em BOOTSTRAP_ADMIN_PHONES (E.164 separados
 * por vírgula, configurados pelo proprietário nas variáveis da hospedagem) recebem o papel de admin
 * ao entrar com código verificado. Depois disso, o próprio admin concede papéis pelo painel.
 * Nada acontece se o usuário já tiver papel (não rebaixa nem sobrescreve).
 */
import type { Profile } from "@/server/auth/service";
import { auditLog, staffDirectory } from "@/server/context";

export function bootstrapPhones(): Set<string> {
  return new Set((process.env.BOOTSTRAP_ADMIN_PHONES ?? "").split(",").map((p) => p.trim()).filter((p) => /^\+55\d{10,11}$/.test(p)));
}

export async function maybeBootstrapAdmin(profile: Profile): Promise<boolean> {
  if (!bootstrapPhones().has(profile.phoneE164)) return false;
  if (await staffDirectory().roleOf(profile.id)) return false;
  await staffDirectory().grant(profile.id, "admin", "bootstrap");
  await auditLog().record({ actor: "system:bootstrap", action: "staff.granted.bootstrap", entity: "staff", entityId: profile.id, details: { role: "admin" } });
  return true;
}
