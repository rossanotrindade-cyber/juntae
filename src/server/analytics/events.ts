import type { Sql } from "../db/sql";
/**
 * Eventos de produto minimizados (§11). Lista fechada de nomes; propriedades filtradas por lista
 * permitida. Nunca telefone, nome ou números de jogos. "instalacao_detectada" não equivale a todas as instalações.
 */
export const EVENT_NAMES = [
  "visita", "onboarding_concluido", "onboarding_pulado", "instalacao_detectada", "cadastro_verificado",
  "primeiro_ocr_valido", "usuario_ativo", "plus_visualizado", "checkout_iniciado", "pagamento_confirmado",
  "cancelamento", "chat_aberto", "chat_assumido", "chat_encerrado",
] as const;
export type EventName = (typeof EVENT_NAMES)[number];

/** Eventos que só o servidor registra (o cliente não pode forjar). */
export const SERVER_ONLY: EventName[] = ["cadastro_verificado", "primeiro_ocr_valido", "pagamento_confirmado", "cancelamento", "chat_aberto", "chat_assumido", "chat_encerrado"];

const ALLOWED_PROPS = new Set(["modality", "billing", "plan", "source", "platform", "feature"]);

export interface AnalyticsEvent { name: EventName; at: number; actor: string; props: Record<string, string> }

export function sanitizeProps(props: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!props || typeof props !== "object") return out;
  for (const [k, v] of Object.entries(props as Record<string, unknown>)) {
    if (ALLOWED_PROPS.has(k) && typeof v === "string" && /^[\w-]{1,40}$/.test(v)) out[k] = v;
  }
  return out;
}

export const FUNNEL: { step: EventName; label: string }[] = [
  { step: "visita", label: "Visitaram o app" },
  { step: "cadastro_verificado", label: "Fizeram cadastro verificado" },
  { step: "plus_visualizado", label: "Viram o Plus" },
  { step: "checkout_iniciado", label: "Iniciaram checkout" },
  { step: "pagamento_confirmado", label: "Pagamento confirmado" },
];

export type FunnelRow = { step: EventName; label: string; count: number; denominator: number | null; rate: number | null };

export interface AnalyticsRepo {
  /** Exclusão de conta: desvincula os eventos do usuário (troca o id pseudônimo por um aleatório), preservando totais. */
  forgetActor(actor: string): Promise<void>;
  track(name: EventName, actor: string, props?: unknown, opts?: { once?: boolean }): Promise<boolean>;
  funnel(from: number, to: number): Promise<FunnelRow[]>;
  counts(from: number, to: number): Promise<Record<string, number>>;
  activeUsers(from: number, to: number): Promise<number>;
}

function funnelFrom(distinctByStep: Map<string, number>): FunnelRow[] {
  let prev: number | null = null;
  return FUNNEL.map(({ step, label }) => {
    const count = distinctByStep.get(step) ?? 0;
    const row = { step, label, count, denominator: prev, rate: prev ? count / prev : null };
    prev = count;
    return row;
  });
}

export class AnalyticsStore implements AnalyticsRepo {
  async forgetActor(actor: string) {
    const anon = `x:${crypto.randomUUID()}`;
    for (const e of this.events) if (e.actor === actor) e.actor = anon;
    for (const k of [...this.firsts]) if (k.endsWith(`:${actor}`)) { this.firsts.delete(k); this.firsts.add(k.slice(0, -actor.length) + anon); }
  }
  private events: AnalyticsEvent[] = [];
  private firsts = new Set<string>();
  constructor(private clock: () => number = () => Date.now()) {}

  async track(name: EventName, actor: string, props?: unknown, opts?: { once?: boolean }) {
    if (opts?.once) {
      const key = `${name}:${actor}`;
      if (this.firsts.has(key)) return false;
      this.firsts.add(key);
    }
    this.events.push({ name, actor, at: this.clock(), props: sanitizeProps(props) });
    return true;
  }

  private inPeriod(from: number, to: number) { return this.events.filter((e) => e.at >= from && e.at < to); }

  /** Atores distintos por etapa. Taxa = etapa ÷ etapa anterior (denominador explícito). */
  async funnel(from: number, to: number) {
    const ev = this.inPeriod(from, to);
    const m = new Map<string, number>();
    for (const { step } of FUNNEL) m.set(step, new Set(ev.filter((e) => e.name === step).map((e) => e.actor)).size);
    return funnelFrom(m);
  }

  async counts(from: number, to: number): Promise<Record<string, number>> {
    const out: Record<string, number> = {};
    for (const e of this.inPeriod(from, to)) out[e.name] = (out[e.name] ?? 0) + 1;
    return out;
  }

  async activeUsers(from: number, to: number) {
    return new Set(this.inPeriod(from, to).filter((e) => e.actor.startsWith("u:")).map((e) => e.actor)).size;
  }
}

export class PgAnalyticsStore implements AnalyticsRepo {
  async forgetActor(actor: string) {
    const anon = `x:${crypto.randomUUID()}`;
    await this.sql.query("update analytics_events set actor = $2 where actor = $1", [actor, anon]);
    await this.sql.query("update analytics_firsts set actor = $2 where actor = $1", [actor, anon]);
  }
  constructor(private sql: Sql, private clock: () => number = () => Date.now()) {}
  async track(name: EventName, actor: string, props?: unknown, opts?: { once?: boolean }) {
    if (opts?.once) {
      const first = await this.sql.query("insert into analytics_firsts (name, actor) values ($1, $2) on conflict do nothing returning name", [name, actor]);
      if (!first.length) return false;
    }
    await this.sql.query("insert into analytics_events (name, actor, props, created_at) values ($1, $2, $3::jsonb, $4)",
      [name, actor, JSON.stringify(sanitizeProps(props)), new Date(this.clock()).toISOString()]);
    return true;
  }
  private range(from: number, to: number) { return [new Date(from).toISOString(), new Date(to).toISOString()]; }
  async funnel(from: number, to: number) {
    const rows = await this.sql.query<{ name: string; n: number }>(
      "select name, count(distinct actor)::int as n from analytics_events where created_at >= $1 and created_at < $2 group by name", this.range(from, to));
    return funnelFrom(new Map(rows.map((r) => [r.name, r.n])));
  }
  async counts(from: number, to: number) {
    const rows = await this.sql.query<{ name: string; n: number }>(
      "select name, count(*)::int as n from analytics_events where created_at >= $1 and created_at < $2 group by name", this.range(from, to));
    return Object.fromEntries(rows.map((r) => [r.name, r.n]));
  }
  async activeUsers(from: number, to: number) {
    const [r] = await this.sql.query<{ n: number }>(
      "select count(distinct actor)::int as n from analytics_events where created_at >= $1 and created_at < $2 and actor like 'u:%'", this.range(from, to));
    return r?.n ?? 0;
  }
}
