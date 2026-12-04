/**
 * Cota mensal de leituras de comprovante (§9). Reserva atômica ANTES da leitura, confirmação quando o
 * processamento válido termina, cancelamento em falha técnica. Chave de idempotência impede dupla contagem.
 * Período = mês civil em America/Sao_Paulo, sem acúmulo (rollover). Free 3, Plus 30 (mensal e anual).
 *
 * Em memória, cada operação é síncrona (sem await entre ler e gravar), portanto atômica no processo.
 * No Supabase, a mesma lógica vive na função SQL reserve_scan com SELECT … FOR UPDATE.
 */
import { PLAN_LIMITS, type PlanId } from "@/domain/plans";

export type ReservationState = "reserved" | "completed" | "cancelled";
export interface Reservation { id: string; userId: string; period: string; key: string; state: ReservationState; createdAt: number }

export function periodOf(now: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit" }).format(now).slice(0, 7);
}

export type ReserveResult =
  | { ok: true; reservation: Reservation; replay: boolean; used: number; limit: number }
  | { ok: false; code: "quota_exceeded"; used: number; limit: number };

export class ScanQuota {
  private byKey = new Map<string, Reservation>(); // `${userId}:${idempotencyKey}`
  private seq = 0;
  constructor(private clock: () => number = () => Date.now()) {}

  /** Leituras que contam no mês: reservadas (em andamento) + concluídas. */
  used(userId: string, period = periodOf(new Date(this.clock()))): number {
    let n = 0;
    for (const r of this.byKey.values()) if (r.userId === userId && r.period === period && r.state !== "cancelled") n++;
    return n;
  }

  reserve(userId: string, plan: PlanId, idempotencyKey: string): ReserveResult {
    const limit = PLAN_LIMITS[plan].scansPerMonth;
    const period = periodOf(new Date(this.clock()));
    const k = `${userId}:${idempotencyKey}`;
    const existing = this.byKey.get(k);
    if (existing && existing.period === period && existing.state !== "cancelled") {
      return { ok: true, reservation: existing, replay: true, used: this.used(userId, period), limit };
    }
    const used = this.used(userId, period);
    if (used >= limit) return { ok: false, code: "quota_exceeded", used, limit };
    const reservation: Reservation = { id: `r_${++this.seq}`, userId, period, key: idempotencyKey, state: "reserved", createdAt: this.clock() };
    this.byKey.set(k, reservation);
    return { ok: true, reservation, replay: false, used: used + 1, limit };
  }

  /** Leituras concluídas no período (todas as contas), para custos. */
  completedInPeriod(period = periodOf(new Date(this.clock()))): number {
    let n = 0;
    for (const r of this.byKey.values()) if (r.period === period && r.state === "completed") n++;
    return n;
  }

  completedFor(userId: string): number {
    let n = 0;
    for (const r of this.byKey.values()) if (r.userId === userId && r.state === "completed") n++;
    return n;
  }

  complete(r: Reservation) { if (r.state === "reserved") r.state = "completed"; }
  cancel(r: Reservation) { if (r.state === "reserved") r.state = "cancelled"; }
}
