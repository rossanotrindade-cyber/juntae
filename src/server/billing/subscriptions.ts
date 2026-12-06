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
import type { Sql } from "../db/sql";
import { appEnv } from "../auth/otp-adapter";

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

/** Segredo fixo, público no repositório: SÓ para o simulador local, nunca em site publicado. */
const DEV_ONLY_SECRET = "dev-only-mock-webhook-secret";

/**
 * Segredo do webhook. null = webhook desligado (recusa tudo).
 * Segurança (auditoria 06/12/2026, VULN-03): antes, sem BILLING_WEBHOOK_SECRET, o site publicado aceitava
 * eventos assinados com o segredo fixo acima, que está no código-fonte. Agora só desenvolvimento local
 * sem banco usa o segredo de teste; em qualquer site publicado o segredo próprio (≥ 32) é obrigatório.
 */
export function webhookSecret(env: Record<string, string | undefined> = process.env): string | null {
  const s = env.BILLING_WEBHOOK_SECRET?.trim();
  if (s && s.length >= 32 && s !== DEV_ONLY_SECRET) return s;
  const published = appEnv(env) !== "development" || !!(env.POSTGRES_URL || env.DATABASE_URL);
  return published ? null : DEV_ONLY_SECRET;
}

const addMonths = (iso: number, m: number) => { const d = new Date(iso); d.setUTCMonth(d.getUTCMonth() + m); return d.toISOString(); };

export type ProcessResult =
  | { ok: true; outcome: "applied" | "duplicate" | "stale_ignored"; subscription?: Subscription }
  | { ok: false; status: number; code: string };

export interface SubRepo {
  /** Exclusão de conta (LGPD): apaga os dados do usuário. No banco, a cascata do perfil já remove; aqui fica explícito. */
  forgetUser(userId: string): Promise<void>;
  /** Executa fn com exclusão mútua pela chave (transação + trava no banco). */
  locked<T>(key: string, fn: (repo: SubRepo) => Promise<T>): Promise<T>;
  insertCheckout(c: Checkout): Promise<void>;
  getCheckout(ref: string): Promise<Checkout | null>;
  latestCheckout(userId: string, product: ProductId): Promise<Checkout | null>;
  getEvent(id: string): Promise<StoredEvent | null>;
  insertEvent(e: StoredEvent): Promise<void>;
  getSub(ref: string): Promise<Subscription | null>;
  saveSub(s: Subscription): Promise<void>;
  listSubs(): Promise<Subscription[]>;
  countEvents(): Promise<number>;
  listEvents(limit: number): Promise<StoredEvent[]>;
}

export class MemorySubRepo implements SubRepo {
  async forgetUser(userId: string) {
    for (const [k, c] of this.checkouts) if (c.userId === userId) this.checkouts.delete(k);
    for (const [k, x] of this.subscriptions) if (x.userId === userId) this.subscriptions.delete(k);
  }
  readonly checkouts = new Map<string, Checkout>();
  readonly subscriptions = new Map<string, Subscription>();
  readonly events = new Map<string, StoredEvent>();
  private chains = new Map<string, Promise<unknown>>();
  async locked<T>(key: string, fn: (repo: SubRepo) => Promise<T>): Promise<T> {
    const prev = this.chains.get(key) ?? Promise.resolve();
    const run = prev.then(() => fn(this), () => fn(this));
    this.chains.set(key, run.catch(() => {}));
    return run;
  }
  async insertCheckout(c: Checkout) { this.checkouts.set(c.ref, { ...c }); }
  async getCheckout(ref: string) { return this.checkouts.get(ref) ?? null; }
  async latestCheckout(userId: string, product: ProductId) {
    return [...this.checkouts.values()].filter((c) => c.userId === userId && c.product === product).sort((a, b) => b.createdAt - a.createdAt)[0] ?? null;
  }
  async getEvent(id: string) { return this.events.get(id) ?? null; }
  async insertEvent(e: StoredEvent) { if (!this.events.has(e.id)) this.events.set(e.id, e); }
  async getSub(ref: string) { const x = this.subscriptions.get(ref); return x ? { ...x } : null; }
  async saveSub(s: Subscription) { this.subscriptions.set(s.ref, { ...s }); }
  async listSubs() { return [...this.subscriptions.values()].map((x) => ({ ...x })); }
  async countEvents() { return this.events.size; }
  async listEvents(limit: number) { return [...this.events.values()].slice(-limit).reverse(); }
}

const isoOf = (v: unknown) => new Date(v instanceof Date ? v : String(v)).toISOString();
const msOf = (v: unknown) => new Date(v instanceof Date ? v : String(v)).getTime();
type SubRow = { provider_ref: string; profile_id: string; product: ProductId; status: SubStatus; period_end: unknown; last_event_at: unknown; needs_review: boolean; updated_at: unknown };
const toSub = (r: SubRow): Subscription => ({
  ref: r.provider_ref, userId: r.profile_id, product: r.product, status: r.status, periodEnd: r.period_end == null ? null : isoOf(r.period_end),
  lastEventAt: isoOf(r.last_event_at), needsReview: r.needs_review, updatedAt: msOf(r.updated_at),
});

export class PgSubRepo implements SubRepo {
  async forgetUser(userId: string) {
    if (!/^[0-9a-f-]{36}$/i.test(userId)) return;
    await this.sql.query("delete from subscriptions where profile_id = $1", [userId]);
    await this.sql.query("delete from checkouts where profile_id = $1", [userId]);
  }
  constructor(private sql: Sql) {}
  async locked<T>(key: string, fn: (repo: SubRepo) => Promise<T>): Promise<T> {
    return this.sql.tx(async (q) => {
      await q.query("select pg_advisory_xact_lock(hashtext($1))", [`sub:${key}`]);
      return fn(new PgSubRepo(q));
    });
  }
  async insertCheckout(c: Checkout) {
    await this.sql.query("insert into checkouts (ref, profile_id, product, created_at) values ($1, $2, $3, $4)", [c.ref, c.userId, c.product, new Date(c.createdAt).toISOString()]);
  }
  async getCheckout(ref: string) {
    const [r] = await this.sql.query<{ ref: string; profile_id: string; product: ProductId; created_at: unknown }>("select * from checkouts where ref = $1", [ref]);
    return r ? { ref: r.ref, userId: r.profile_id, product: r.product, createdAt: msOf(r.created_at) } : null;
  }
  async latestCheckout(userId: string, product: ProductId) {
    const [r] = await this.sql.query<{ ref: string; profile_id: string; product: ProductId; created_at: unknown }>(
      "select * from checkouts where profile_id = $1 and product = $2 order by created_at desc limit 1", [userId, product]);
    return r ? { ref: r.ref, userId: r.profile_id, product: r.product, createdAt: msOf(r.created_at) } : null;
  }
  async getEvent(id: string) {
    const [r] = await this.sql.query<{ external_id: string; payload_hash: string; type: EventType; received_at: unknown; outcome: string; subscription_ref: string | null }>(
      "select * from webhook_events where external_id = $1", [id]);
    return r ? { id: r.external_id, hash: r.payload_hash, type: r.type, receivedAt: msOf(r.received_at), outcome: r.outcome, subscriptionRef: r.subscription_ref } : null;
  }
  async insertEvent(e: StoredEvent) {
    await this.sql.query(
      "insert into webhook_events (external_id, payload_hash, type, received_at, outcome, subscription_ref) values ($1, $2, $3, $4, $5, $6) on conflict (external_id) do nothing",
      [e.id, e.hash, e.type, new Date(e.receivedAt).toISOString(), e.outcome, e.subscriptionRef]);
  }
  async getSub(ref: string) {
    const [r] = await this.sql.query<SubRow>("select * from subscriptions where provider_ref = $1", [ref]);
    return r ? toSub(r) : null;
  }
  async saveSub(s: Subscription) {
    await this.sql.query(
      `insert into subscriptions (provider_ref, profile_id, product, status, period_end, last_event_at, needs_review, updated_at)
       values ($1, $2, $3, $4, $5, $6, $7, $8)
       on conflict (provider_ref) do update set status = excluded.status, period_end = excluded.period_end, last_event_at = excluded.last_event_at,
         needs_review = excluded.needs_review, updated_at = excluded.updated_at`,
      [s.ref, s.userId, s.product, s.status, s.periodEnd, s.lastEventAt, s.needsReview, new Date(s.updatedAt).toISOString()]);
  }
  async listSubs() { return (await this.sql.query<SubRow>("select * from subscriptions order by updated_at desc limit 1000")).map(toSub); }
  async countEvents() {
    const [r] = await this.sql.query<{ n: number | string }>("select count(*)::int as n from webhook_events");
    return Number(r?.n ?? 0);
  }
  async listEvents(limit: number) {
    const rows = await this.sql.query<{ external_id: string; payload_hash: string; type: EventType; received_at: unknown; outcome: string; subscription_ref: string | null }>(
      "select * from webhook_events order by received_at desc limit $1", [limit]);
    return rows.map((r) => ({ id: r.external_id, hash: r.payload_hash, type: r.type, receivedAt: msOf(r.received_at), outcome: r.outcome, subscriptionRef: r.subscription_ref }));
  }
}

export class SubscriptionService {
  readonly repo: SubRepo;
  constructor(
    private clock: () => number = () => Date.now(),
    private onPlanChange: (userId: string, plan: "free" | "plus") => void | Promise<void> = () => {},
    repo?: SubRepo,
  ) {
    this.repo = repo ?? new MemorySubRepo();
  }

  async startCheckout(userId: string, billing: Billing): Promise<Checkout> {
    const c: Checkout = { ref: `ck_${randomBytes(9).toString("base64url")}`, userId, product: productFor(billing), createdAt: this.clock() };
    await this.repo.insertCheckout(c);
    return c;
  }

  async forUser(userId: string): Promise<Subscription | null> {
    return (await this.repo.listSubs()).filter((s) => s.userId === userId).sort((a, b) => b.updatedAt - a.updatedAt)[0] ?? null;
  }

  list() { return this.repo.listSubs(); }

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

  async process(rawBody: string, signature: string | null, secret: string): Promise<ProcessResult> {
    if (!this.verify(rawBody, signature, secret)) return { ok: false, status: 401, code: "invalid_signature" };
    let ev: WebhookEvent;
    try { ev = JSON.parse(rawBody) as WebhookEvent; } catch { return { ok: false, status: 400, code: "invalid_json" }; }
    if (!ev?.id || !EVENT_TYPES.includes(ev.type) || !ev.data?.checkoutRef || !ev.data.subscriptionRef || Number.isNaN(Date.parse(ev.occurredAt))) {
      return { ok: false, status: 422, code: "invalid_event" };
    }
    const hash = createHash("sha256").update(rawBody).digest("hex");
    // trava pela assinatura: eventos da mesma assinatura (e reenvios do mesmo id) são processados um por vez
    const result = await this.repo.locked(ev.data.subscriptionRef, async (repo) => {
      const prev = await repo.getEvent(ev.id);
      if (prev) return prev.hash === hash ? { ok: true as const, outcome: "duplicate" as const } : { ok: false as const, status: 409, code: "event_id_conflict" };

      const store = (outcome: string) => repo.insertEvent({ id: ev.id, hash, type: ev.type, receivedAt: this.clock(), outcome, subscriptionRef: ev.data.subscriptionRef });
      const checkout = await repo.getCheckout(ev.data.checkoutRef);
      const product = PRODUCTS[ev.data.product as ProductId];
      if (!checkout) { await store("rejected:unknown_checkout"); return { ok: false as const, status: 422, code: "unknown_checkout" }; }
      if (!product || ev.data.product !== checkout.product || Math.abs(ev.data.amount - product.amount) > 0.001 || ev.data.currency !== product.currency) {
        await store("rejected:mismatch"); return { ok: false as const, status: 422, code: "product_mismatch" };
      }

      let sub = await repo.getSub(ev.data.subscriptionRef);
      if (sub && sub.userId !== checkout.userId) { await store("rejected:owner_mismatch"); return { ok: false as const, status: 422, code: "owner_mismatch" }; }
      const terminal = ev.type === "payment.refunded" || ev.type === "payment.chargeback";
      if (sub && !terminal && (Date.parse(ev.occurredAt) < Date.parse(sub.lastEventAt) || sub.status === "refunded" || sub.status === "chargeback")) {
        await store("stale_ignored"); return { ok: true as const, outcome: "stale_ignored" as const, subscription: sub };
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
      await repo.saveSub(sub);
      await store("applied");
      return { ok: true as const, outcome: "applied" as const, subscription: sub };
    });
    if (result.ok && result.outcome === "applied" && result.subscription) {
      await this.onPlanChange(result.subscription.userId, this.entitled(result.subscription) ? "plus" : "free");
    }
    return result;
  }

  /** Reconciliação periódica: expira períodos vencidos e realinha o plano de cada assinante. */
  async reconcile(): Promise<{ checked: number; changed: { ref: string; userId: string; plan: "free" | "plus" }[] }> {
    const now = this.clock();
    const changed: { ref: string; userId: string; plan: "free" | "plus" }[] = [];
    const latest = new Map<string, Subscription>();
    const all = await this.repo.listSubs();
    for (const s of all) {
      if ((s.status === "canceled" || s.status === "past_due" || s.status === "active") && s.periodEnd && Date.parse(s.periodEnd) <= now) {
        s.status = "expired"; s.updatedAt = now;
        await this.repo.saveSub(s);
      }
      const cur = latest.get(s.userId);
      if (!cur || s.updatedAt > cur.updatedAt) latest.set(s.userId, s);
    }
    for (const s of latest.values()) {
      const plan = this.entitled(s, now) ? "plus" : "free";
      changed.push({ ref: s.ref, userId: s.userId, plan });
      await this.onPlanChange(s.userId, plan);
    }
    return { checked: all.length, changed };
  }
}
