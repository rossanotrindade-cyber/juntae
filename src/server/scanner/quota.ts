/**
 * Cota mensal de leituras de comprovante (§9). Reserva atômica ANTES da leitura, confirmação quando o
 * processamento válido termina, cancelamento em falha técnica. Chave de idempotência impede dupla contagem.
 * Período = mês civil em America/Sao_Paulo, sem acúmulo (rollover). Free 3, Plus 30 (mensal e anual).
 *
 * Em memória, cada operação é síncrona (sem await entre ler e gravar), portanto atômica no processo.
 * No Supabase, a mesma lógica vive na função SQL reserve_scan com SELECT … FOR UPDATE.
 */
import { PLAN_LIMITS, type PlanId } from "@/domain/plans";
import type { Sql } from "../db/sql";

export type ReservationState = "reserved" | "completed" | "cancelled";
export interface Reservation { id: string; userId: string; period: string; key: string; state: ReservationState; createdAt: number }

export function periodOf(now: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit" }).format(now).slice(0, 7);
}

export type ReserveResult =
  | { ok: true; reservation: Reservation; replay: boolean; used: number; limit: number }
  | { ok: false; code: "quota_exceeded"; used: number; limit: number };

export interface QuotaRepo {
  /** Exclusão de conta (LGPD): apaga os dados do usuário. No banco, a cascata do perfil já remove; aqui fica explícito. */
  forgetUser(userId: string): Promise<void>;
  used(userId: string): Promise<number>;
  reserve(userId: string, plan: PlanId, idempotencyKey: string): Promise<ReserveResult>;
  completedInPeriod(): Promise<number>;
  completedFor(userId: string): Promise<number>;
  complete(r: Reservation): Promise<void>;
  cancel(r: Reservation): Promise<void>;
}

export class ScanQuota implements QuotaRepo {
  async forgetUser(userId: string) { for (const [k, r] of this.byKey) if (r.userId === userId) this.byKey.delete(k); }
  private byKey = new Map<string, Reservation>(); // `${userId}:${idempotencyKey}`
  private seq = 0;
  constructor(private clock: () => number = () => Date.now()) {}

  /** Leituras que contam no mês: reservadas (em andamento) + concluídas. */
  async used(userId: string) { return this.usedSync(userId); }
  private usedSync(userId: string, period = periodOf(new Date(this.clock()))): number {
    let n = 0;
    for (const r of this.byKey.values()) if (r.userId === userId && r.period === period && r.state !== "cancelled") n++;
    return n;
  }

  async reserve(userId: string, plan: PlanId, idempotencyKey: string): Promise<ReserveResult> {
    const limit = PLAN_LIMITS[plan].scansPerMonth;
    const period = periodOf(new Date(this.clock()));
    const k = `${userId}:${idempotencyKey}`;
    const existing = this.byKey.get(k);
    if (existing && existing.period === period && existing.state !== "cancelled") {
      return { ok: true, reservation: existing, replay: true, used: this.usedSync(userId, period), limit };
    }
    const used = this.usedSync(userId, period);
    if (used >= limit) return { ok: false, code: "quota_exceeded", used, limit };
    const reservation: Reservation = { id: `r_${++this.seq}`, userId, period, key: idempotencyKey, state: "reserved", createdAt: this.clock() };
    this.byKey.set(k, reservation);
    return { ok: true, reservation, replay: false, used: used + 1, limit };
  }

  /** Leituras concluídas no período (todas as contas), para custos. */
  async completedInPeriod(period = periodOf(new Date(this.clock()))): Promise<number> {
    let n = 0;
    for (const r of this.byKey.values()) if (r.period === period && r.state === "completed") n++;
    return n;
  }

  async completedFor(userId: string): Promise<number> {
    let n = 0;
    for (const r of this.byKey.values()) if (r.userId === userId && r.state === "completed") n++;
    return n;
  }

  async complete(r: Reservation) { const x = this.find(r); if (x?.state === "reserved") { x.state = "completed"; r.state = "completed"; } }
  async cancel(r: Reservation) { const x = this.find(r); if (x?.state === "reserved") { x.state = "cancelled"; r.state = "cancelled"; } }
  private find(r: Reservation) { return this.byKey.get(`${r.userId}:${r.key}`); }
}

/** Cota no Postgres: usa as funções atômicas reserve_scan/finish_scan (migration da Fase C). */
export class PgScanQuota implements QuotaRepo {
  async forgetUser(userId: string) { if (UUID_RE.test(userId)) await this.sql.query("delete from scan_reservations where profile_id = $1", [userId]); }
  constructor(private sql: Sql, private clock: () => number = () => Date.now()) {}
  private period() { return periodOf(new Date(this.clock())); }

  async used(userId: string) {
    const [r] = await this.sql.query<{ n: number | string }>(
      "select count(*)::int as n from scan_reservations where profile_id = $1 and period = $2 and state <> 'cancelled'", [userId, this.period()]);
    return Number(r?.n ?? 0);
  }
  async reserve(userId: string, plan: PlanId, idempotencyKey: string): Promise<ReserveResult> {
    const [r] = await this.sql.query<{ ok: boolean; reservation_id: number | string | null; used: number; scan_limit: number; replay: boolean }>(
      "select * from reserve_scan($1, $2, $3)", [userId, idempotencyKey, new Date(this.clock()).toISOString()]);
    // o limite vem do plano gravado no perfil (mesma fonte da sessão no modo banco)
    void plan;
    const limit = Number(r!.scan_limit);
    if (!r!.ok) return { ok: false, code: "quota_exceeded", used: Number(r!.used), limit };
    return {
      ok: true, replay: r!.replay, used: Number(r!.used), limit,
      reservation: { id: String(r!.reservation_id), userId, period: this.period(), key: idempotencyKey, state: "reserved", createdAt: this.clock() },
    };
  }
  async completedInPeriod() {
    const [r] = await this.sql.query<{ n: number | string }>("select count(*)::int as n from scan_reservations where period = $1 and state = 'completed'", [this.period()]);
    return Number(r?.n ?? 0);
  }
  async completedFor(userId: string) {
    const [r] = await this.sql.query<{ n: number | string }>("select count(*)::int as n from scan_reservations where profile_id = $1 and state = 'completed'", [userId]);
    return Number(r?.n ?? 0);
  }
  async complete(r: Reservation) { await this.sql.query("select finish_scan($1, true)", [Number(r.id)]); r.state = "completed"; }
  async cancel(r: Reservation) { await this.sql.query("select finish_scan($1, false)", [Number(r.id)]); r.state = "cancelled"; }
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
