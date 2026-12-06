import { analytics, auditLog, subscriptions } from "@/server/context";
import { webhookSecret } from "./subscriptions";

/** Processa um webhook (rota pública e simulador de dev usam o mesmo caminho). */
export async function handleWebhook(raw: string, signature: string | null) {
  const secret = webhookSecret();
  if (!secret) {
    await auditLog().record({ actor: "provider:webhook", action: "webhook.rejected", entity: "webhook", entityId: "-", details: { code: "not_configured" } });
    return { ok: false as const, status: 503, code: "not_configured" };
  }
  const r = await subscriptions().process(raw, signature, secret);
  if (!r.ok) {
    await auditLog().record({ actor: "provider:webhook", action: "webhook.rejected", entity: "webhook", entityId: "-", details: { code: r.code } });
    return r;
  }
  if (r.outcome === "applied" && r.subscription) {
    const s = r.subscription;
    await auditLog().record({ actor: "provider:webhook", action: "subscription.updated", entity: "subscription", entityId: s.ref, details: { status: s.status } });
    if (s.status === "active") await analytics().track("pagamento_confirmado", `u:${s.userId}`, { plan: "plus" });
    if (s.status === "canceled") await analytics().track("cancelamento", `u:${s.userId}`);
  }
  return r;
}
