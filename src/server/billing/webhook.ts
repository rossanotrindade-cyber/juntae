import { analytics, auditLog, subscriptions } from "@/server/context";
import { webhookSecret } from "./subscriptions";

/** Processa um webhook (rota pública e simulador de dev usam o mesmo caminho). */
export function handleWebhook(raw: string, signature: string | null) {
  const r = subscriptions().process(raw, signature, webhookSecret());
  if (!r.ok) {
    auditLog().record({ actor: "provider:webhook", action: "webhook.rejected", entity: "webhook", entityId: "-", details: { code: r.code } });
    return r;
  }
  if (r.outcome === "applied" && r.subscription) {
    const s = r.subscription;
    auditLog().record({ actor: "provider:webhook", action: "subscription.updated", entity: "subscription", entityId: s.ref, details: { status: s.status } });
    if (s.status === "active") analytics().track("pagamento_confirmado", `u:${s.userId}`, { plan: "plus" });
    if (s.status === "canceled") analytics().track("cancelamento", `u:${s.userId}`);
  }
  return r;
}
