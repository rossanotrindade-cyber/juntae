/**
 * Primeiro administrador do site publicado. Os telefones em BOOTSTRAP_ADMIN_PHONES (E.164 separados
 * por vírgula, configurados pelo proprietário nas variáveis da hospedagem) recebem o papel de admin
 * ao entrar com código verificado ou na próxima visita com a sessão já aberta (Perfil ou admin). Depois disso, o próprio admin concede papéis pelo painel.
 * Nada acontece se o usuário já tiver papel (não rebaixa nem sobrescreve).
 */
import type { Profile } from "@/server/auth/service";
import { auditLog, staffDirectory } from "@/server/context";
import { normalizeBrazilianWhatsApp } from "@/server/auth/phone";

/**
 * Aceita o número como a pessoa costuma escrever: "+5551987654321", "+55 51 98765-4321",
 * "(51) 98765-4321" ou "51987654321", separados por vírgula, ponto e vírgula ou quebra de linha.
 */
export function bootstrapPhones(): Set<string> {
  const out = new Set<string>();
  for (const raw of (process.env.BOOTSTRAP_ADMIN_PHONES ?? "").split(/[,;\n]/)) {
    const v = raw.trim();
    if (!v) continue;
    const r = normalizeBrazilianWhatsApp(v);
    if (r.ok) out.add(r.e164);
  }
  return out;
}

export async function maybeBootstrapAdmin(profile: Profile): Promise<boolean> {
  if (!bootstrapPhones().has(profile.phoneE164)) return false;
  if (await staffDirectory().roleOf(profile.id)) return false;
  await staffDirectory().grant(profile.id, "admin", "bootstrap");
  await auditLog().record({ actor: "system:bootstrap", action: "staff.granted.bootstrap", entity: "staff", entityId: profile.id, details: { role: "admin" } });
  return true;
}
