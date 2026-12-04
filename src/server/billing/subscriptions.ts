/**
 * Assinatura Plus (MOCK, Fase D). O Plus só é ativado por evento de webhook verificado — nunca pelo
 * retorno do checkout. Contrato de evento NEUTRO e interno: o adaptador Perfect Pay real (Fase E,
 * após autorização escrita) traduzirá os campos oficiais para este formato.
 *
 *  - Autenticidade: HMAC-SHA256 do corpo com segredo do servidor (mock do mecanismo real a confirmar).
 *  - Idempotência: id externo único; mesmo id com conteúdo diferente é recusado e auditado.
 *  - Associação: checkout criado por conta autenticada; produto, valor e moeda têm de bater.
 *  - Fora de ordem: evento mais antigo que o último aplicado não regride o estado (reembolso e
 *    chargeback são terminais e sempre aplicam).
 *  - Cancelamento mantém o Plus até o fim do período pago; reembolso/chargeback encerram na hora e
 *    marcam para revisão.
 */
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { PLUS_PRICES, type Billing } from "@/domain/plans";

export const PRODUCTS = {
  "juntae-plus-mensal": { billing: "monthly" as Billing, amount: PLUS_PRICES.monthly.amount, currency: "BRL", months: 1 },
  "juntae-plus-anual": { billing: "annual" as Billing, amount: PLUS_PRICES.annual.amount, currency: "BRL", months: 12 },
} as const;
export type ProductId = keyof typeof PRODUCTS;
export const productFor = (b: Billing): ProductId => (b === "annual" ? "juntae-plus-anual" : "juntae-plus-mensal");

export type EventType = "payment.approved" | "subscription.renewed" | "subscription.canceled" | "payment.refunded" | "payment.chargeback" | "payment.failed";
export const EVENT_TYPES: EventType[] = ["payment.approved", "subscription.renewed", "subscription.canceled", "payment.refunded", "payment.chargeback", "payment.failed"];

export interface WebhookEvent {
  id: string; type: EventType; occurredAt: string;
  data: { checkoutRef: string; subscriptionRef: string; product: string; amount: number; currency: string; periodEnd?: string };
}

export type SubStatus = "pending" | "active" | "canceled" | "past_due" | "refunded" | "chargeback" | "expired";
export const SUB_STATUS_LABEL: Record<SubStatus, string> = {
  pending: "Aguardando confirmação", active: "Ativa", canceled: "Cancelada (acesso até o fim do período)", past_due: "Pagamento pendente",
  refunded: "Reembolsada", chargeback: "Contestada (em revisão)", expired: "Encerrada",
};

export interface Checkout { ref: string; userId: string; product: ProductId; createdAt: number }
export interface Subscription {
  ref: string; userId: string; product: ProductId; status: SubStatus; periodEnd: string | null;
  lastEventAt: string; needsReview: boolean; updatedAt: number;
}
export interface StoredEvent { id: string; hash: string; type: EventType; receivedAt: number; outcome: string; subscriptionRef: string | null }

export function signBody(secret: string, body: string) {
  return createHmac("sha256", secret).update(body).digest("hex");
}

export function webhookSecret(): string {
  const s = process.env.BILLING_WEBHOOK_SECRET;
  if (s) return s;
  if (process.env.NEXT_PUBLIC_APP_ENV === "production") throw new Error("BILLING_WEBHOOK_SECRET ausente em produção");
  return "dev-only-mock-webhook-secret";
}

const addMonths = (iso: number, m: number) => { const d = new Date(iso); d.setUTCMonth(d.getUTCMonth() + m); return d.toISOString(); };

export type ProcessResult =
  | { ok: true; outcome: "applied" | "duplicate" | "stale_ignored"; subscription?: Subscription }
  | { ok: false; status: number; code: string };

export class SubscriptionService {
  readonly checkouts = new Map<string, Checkout>();
  readonly subscriptions = new Map<string, Subscription>();
  readonly events = new Map<string, StoredEvent>();
  constructor(private clock: () => number = () => Date.now(), private onPlanChange: (userId: string, plan: "free" | "plus") => void = () => {}) {}

  startCheckout(userId: string, billing: Billing): Checkout {
    const c: Checkout = { ref: `ck_${randomBytes(9).toString("base64url")}`, userId, product: productFor(billing), createdAt: this.clock() };
    this.checkouts.set(c.ref, c);
    return c;
  }

  forUser(userId: string): Subscription | null {
    return [...this.subscriptions.values()].filter((s) => s.userId === userId).sort((a, b) => b.updatedAt - a.updatedAt)[0] ?? null;
  }

  /** Plus vigente: ativa, ou cancelada/pendente ainda dentro do período pago. */
  entitled(s: Subscription | null, now = this.clock()): boolean {
    if (!s || !s.periodEnd) return false;
    if (s.status === "active") return Date.parse(s.periodEnd) > now;
    if (s.status === "canceled" || s.status === "past_due") return Date.parse(s.periodEnd) > now;
    return false;
  }

  verify(rawBody: string, signature: string | null, secret: string): boolean {
    if (!signature || !/^[0-9a-f]{64}$/.test(signature)) return false;
    return timingSafeEqual(Buffer.from(signBody(secret, rawBody), "hex"), Buffer.from(signature, "hex"));
  }

  process(rawBody: string, signature: string | null, secret: string): ProcessResult {
    if (!this.verify(rawBody, signature, secret)) return { ok: false, status: 401, code: "invalid_signature" };
    let ev: WebhookEvent;
    try { ev = JSON.parse(rawBody) as WebhookEvent; } catch { return { ok: false, status: 400, code: "invalid_json" }; }
    if (!ev?.id || !EVENT_TYPES.includes(ev.type) || !ev.data?.checkoutRef || !ev.data.subscriptionRef || Number.isNaN(Date.parse(ev.occurredAt))) {
      return { ok: false, status: 422, code: "invalid_event" };
    }
    const hash = createHash("sha256").update(rawBody).digest("hex");
    const prev = this.events.get(ev.id);
    if (prev) return prev.hash === hash ? { ok: true, outcome: "duplicate" } : { ok: false, status: 409, code: "event_id_conflict" };

    const store = (outcome: string) => this.events.set(ev.id, { id: ev.id, hash, type: ev.type, receivedAt: this.clock(), outcome, subscriptionRef: ev.data.subscriptionRef });
    const checkout = this.checkouts.get(ev.data.checkoutRef);
    const product = PRODUCTS[ev.data.product as ProductId];
    if (!checkout) { store("rejected:unknown_checkout"); return { ok: false, status: 422, code: "unknown_checkout" }; }
    if (!product || ev.data.product !== checkout.product || Math.abs(ev.data.amount - product.amount) > 0.001 || ev.data.currency !== product.currency) {
      store("rejected:mismatch"); return { ok: false, status: 422, code: "product_mismatch" };
    }

    let sub = this.subscriptions.get(ev.data.subscriptionRef);
    if (sub && sub.userId !== checkout.userId) { store("rejected:owner_mismatch"); return { ok: false, status: 422, code: "owner_mismatch" }; }
    const terminal = ev.type === "payment.refunded" || ev.type === "payment.chargeback";
    if (sub && !terminal && (Date.parse(ev.occurredAt) < Date.parse(sub.lastEventAt) || sub.status === "refunded" || sub.status === "chargeback")) {
      store("stale_ignored"); return { ok: true, outcome: "stale_ignored", subscription: sub };
    }
    sub ??= { ref: ev.data.subscriptionRef, userId: checkout.userId, product: checkout.product, status: "pending", periodEnd: null, lastEventAt: ev.occurredAt, needsReview: false, updatedAt: this.clock() };
    const occurred = Date.parse(ev.occurredAt);
    switch (ev.type) {
      case "payment.approved":
      case "subscription.renewed": {
        const base = Math.max(occurred, sub.periodEnd ? Date.parse(sub.periodEnd) : 0);
        sub.periodEnd = ev.data.periodEnd ?? addMonths(ev.type === "payment.approved" && sub.status !== "active" ? occurred : base, product.months);
        sub.status = "active";
        break;
      }
      case "subscription.canceled": sub.status = sub.periodEnd ? "canceled" : "expired"; break;
      case "payment.failed": sub.status = "past_due"; break;
      case "payment.refunded": sub.status = "refunded"; sub.needsReview = true; break;
      case "payment.chargeback": sub.status = "chargeback"; sub.needsReview = true; break;
    }
    if (Date.parse(ev.occurredAt) > Date.parse(sub.lastEventAt)) sub.lastEventAt = ev.occurredAt;
    sub.updatedAt = this.clock();
    this.subscriptions.set(sub.ref, sub);
    store("applied");
    this.onPlanChange(sub.userId, this.entitled(sub) ? "plus" : "free");
    return { ok: true, outcome: "applied", subscription: sub };
  }

  /** Reconciliação periódica: expira períodos vencidos e realinha o plano de cada assinante. */
  reconcile(): { checked: number; changed: { ref: string; userId: string; plan: "free" | "plus" }[] } {
    const now = this.clock();
    const changed: { ref: string; userId: string; plan: "free" | "plus" }[] = [];
    const latest = new Map<string, Subscription>();
    for (const s of this.subscriptions.values()) {
      if ((s.status === "canceled" || s.status === "past_due" || s.status === "active") && s.periodEnd && Date.parse(s.periodEnd) <= now) { s.status = "expired"; s.updatedAt = now; }
      const cur = latest.get(s.userId);
      if (!cur || s.updatedAt > cur.updatedAt) latest.set(s.userId, s);
    }
    for (const s of latest.values()) {
      const plan = this.entitled(s, now) ? "plus" : "free";
      changed.push({ ref: s.ref, userId: s.userId, plan });
      this.onPlanChange(s.userId, plan);
    }
    return { checked: this.subscriptions.size, changed };
  }
}
