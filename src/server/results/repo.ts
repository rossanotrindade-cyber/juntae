/**
 * Resultados reais guardados no servidor (tabelas contests, draw_segments, prize_tiers, ingestion_runs).
 * Mesma regra nas duas implementações (memória e Postgres):
 *  - concurso novo: insere;
 *  - mesmo sorteio: só completa rateio/status, nunca regride (rateio publicado não volta a pendente);
 *  - números diferentes de um concurso já guardado: NÃO sobrescreve; registra conflito para a equipe.
 */
import { MODALITIES, type ModalityId } from "@/domain/modalities";
import { BET_RULES } from "@/domain/bet-rules";
import type { SegmentValue } from "@/domain/draw";
import type { Contest, ContestStatus, PrizeTier } from "@/fixtures/contests";
import type { Sql } from "../db/sql";

export type UpsertResult = "inserted" | "unchanged" | "updated" | "conflict";

export interface SyncRun {
  startedAt: string;
  finishedAt: string;
  counts: Record<UpsertResult | "rejected" | "failed", number>;
  errors: { modality: string; contest?: number; message: string }[];
}

export interface ResultsRepo {
  upsert(c: Contest): Promise<UpsertResult>;
  /** Do mais recente para o mais antigo. */
  history(m: ModalityId, limit?: number): Promise<Contest[]>;
  get(m: ModalityId, n: number): Promise<Contest | undefined>;
  numbers(m: ModalityId): Promise<number[]>;
  recordRun(run: SyncRun): Promise<void>;
  lastRuns(limit?: number): Promise<SyncRun[]>;
}

/** JSON com chaves em ordem fixa (o jsonb do Postgres reordena as chaves). */
export function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(",")}]`;
  if (v && typeof v === "object") return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stable((v as Record<string, unknown>)[k])}`).join(",")}}`;
  return JSON.stringify(v ?? null);
}

/** Decide o que fazer com um resultado que chegou de novo. */
export function mergeIncoming(current: Contest | undefined, incoming: Contest): { result: UpsertResult; next?: Contest } {
  if (!current) return { result: "inserted", next: incoming };
  if (stable([current.date, current.segments]) !== stable([incoming.date, incoming.segments])) return { result: "conflict" };
  const prizes = incoming.prizes ?? current.prizes;
  const status: ContestStatus = prizes ? "published" : current.status === "provisional" && incoming.status === "provisional" ? "provisional" : "awaiting-prizes";
  const next: Contest = { ...current, prizes, status, accumulated: !!prizes && prizes[0]?.winners === 0, nextDraw: incoming.nextDraw ?? current.nextDraw, fetchedAt: incoming.fetchedAt };
  const same = stable([current.prizes, current.status, current.nextDraw]) === stable([next.prizes, next.status, next.nextDraw]);
  return same ? { result: "unchanged" } : { result: "updated", next };
}

export class MemoryResultsRepo implements ResultsRepo {
  private rows = new Map<string, Contest>();
  private runs: SyncRun[] = [];
  private k = (m: ModalityId, n: number) => `${m}:${n}`;
  async upsert(c: Contest) {
    const { result, next } = mergeIncoming(this.rows.get(this.k(c.modality, c.number)), c);
    if (next) this.rows.set(this.k(c.modality, c.number), structuredClone(next));
    return result;
  }
  async history(m: ModalityId, limit = 60) {
    return [...this.rows.values()].filter((c) => c.modality === m).sort((a, b) => b.number - a.number).slice(0, limit).map((c) => structuredClone(c));
  }
  async get(m: ModalityId, n: number) { const c = this.rows.get(this.k(m, n)); return c && structuredClone(c); }
  async numbers(m: ModalityId) { return (await this.history(m, 10_000)).map((c) => c.number); }
  async recordRun(run: SyncRun) { this.runs.unshift(run); this.runs.length = Math.min(this.runs.length, 50); }
  async lastRuns(limit = 10) { return this.runs.slice(0, limit); }
}

const toDb = (s: ContestStatus) => (s === "awaiting-prizes" ? "awaiting_prizes" : s);
const fromDb = (s: string): ContestStatus => (s === "awaiting_prizes" ? "awaiting-prizes" : (s as ContestStatus));
const json = <T>(v: unknown): T => (typeof v === "string" ? JSON.parse(v) : v) as T;
const dateStr = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10));

type Row = { id: number; modality_id: string; number: number; draw_date: unknown; status: string; source: string; fetched_at: unknown; next_draw: unknown };

export class PgResultsRepo implements ResultsRepo {
  constructor(private sql: Sql) {}

  private async hydrate(q: Sql, rows: Row[]): Promise<Contest[]> {
    if (!rows.length) return [];
    const ids = rows.map((r) => r.id);
    const segs = await q.query<{ contest_id: number; payload: unknown }>("select contest_id, payload from draw_segments where contest_id = any($1::bigint[])", [ids]);
    const prizes = await q.query<{ contest_id: number; tier_id: string; label: string; winners: number; amount_each: unknown }>(
      "select contest_id, tier_id, label, winners, amount_each from prize_tiers where contest_id = any($1::bigint[])", [ids]);
    return rows.map((r) => {
      const modality = r.modality_id as ModalityId;
      const segments = segs.filter((s) => Number(s.contest_id) === Number(r.id)).map((s) => json<SegmentValue>(s.payload));
      const tiers = prizes.filter((p) => Number(p.contest_id) === Number(r.id));
      const list: PrizeTier[] | null = tiers.length ? tiers.map((p) => ({ tierId: p.tier_id, tier: p.label, winners: Number(p.winners), amountEach: Number(p.amount_each) })) : null;
      const ordered = list && sortTiers(modality, list);
      return {
        modality, number: Number(r.number), date: dateStr(r.draw_date), status: fromDb(r.status), segments: sortSegments(modality, segments),
        prizes: ordered, accumulated: !!ordered && ordered[0]?.winners === 0, nextDraw: r.next_draw ? json(r.next_draw) : null,
        source: r.source === "caixa" ? "caixa" : "fixture-demo", fetchedAt: new Date(String(r.fetched_at instanceof Date ? r.fetched_at.toISOString() : r.fetched_at)).toISOString(),
        demo: r.source !== "caixa",
      } satisfies Contest;
    });
  }

  async upsert(c: Contest): Promise<UpsertResult> {
    return this.sql.tx(async (q) => {
      const [row] = await q.query<Row>("select * from contests where modality_id = $1 and number = $2 for update", [c.modality, c.number]);
      const current = row ? (await this.hydrate(q, [row]))[0] : undefined;
      const { result, next } = mergeIncoming(current, c);
      if (!next) return result;
      let id = row?.id;
      if (!row) {
        const [ins] = await q.query<{ id: number }>(
          "insert into contests (modality_id, number, draw_date, status, source, fetched_at, next_draw) values ($1,$2,$3,$4::contest_status,$5,$6,$7::jsonb) on conflict (modality_id, number) do nothing returning id",
          [c.modality, c.number, c.date, toDb(next.status), next.source, next.fetchedAt, next.nextDraw ? JSON.stringify(next.nextDraw) : null]);
        if (!ins) return "unchanged"; // outra execução inseriu ao mesmo tempo
        id = ins.id;
        for (const s of next.segments) await q.query("insert into draw_segments (contest_id, key, kind, payload) values ($1,$2,$3,$4::jsonb)", [id, s.key, s.kind, JSON.stringify(s)]);
      } else {
        await q.query("update contests set status = $2::contest_status, fetched_at = $3, next_draw = $4::jsonb where id = $1", [id, toDb(next.status), next.fetchedAt, next.nextDraw ? JSON.stringify(next.nextDraw) : null]);
        await q.query("delete from prize_tiers where contest_id = $1", [id]);
      }
      for (const p of next.prizes ?? []) {
        await q.query("insert into prize_tiers (contest_id, tier_id, label, winners, amount_each) values ($1,$2,$3,$4,$5)", [id, p.tierId, p.tier, p.winners, p.amountEach]);
      }
      return result;
    });
  }

  async history(m: ModalityId, limit = 60) {
    const rows = await this.sql.query<Row>("select * from contests where modality_id = $1 order by number desc limit $2", [m, limit]);
    return this.hydrate(this.sql, rows);
  }
  async get(m: ModalityId, n: number) {
    const rows = await this.sql.query<Row>("select * from contests where modality_id = $1 and number = $2", [m, n]);
    return (await this.hydrate(this.sql, rows))[0];
  }
  async numbers(m: ModalityId) {
    return (await this.sql.query<{ number: number }>("select number from contests where modality_id = $1 order by number desc", [m])).map((r) => Number(r.number));
  }
  async recordRun(run: SyncRun) {
    await this.sql.query("insert into ingestion_runs (started_at, finished_at, counts, errors) values ($1,$2,$3::jsonb,$4::jsonb)", [run.startedAt, run.finishedAt, JSON.stringify(run.counts), JSON.stringify(run.errors)]);
  }
  async lastRuns(limit = 10) {
    const rows = await this.sql.query<{ started_at: unknown; finished_at: unknown; counts: unknown; errors: unknown }>("select started_at, finished_at, counts, errors from ingestion_runs order by id desc limit $1", [limit]);
    const iso = (v: unknown) => new Date(v instanceof Date ? v.toISOString() : String(v)).toISOString();
    return rows.map((r) => ({ startedAt: iso(r.started_at), finishedAt: iso(r.finished_at), counts: json(r.counts), errors: json(r.errors) }) as SyncRun);
  }
}

function sortSegments(m: ModalityId, segs: SegmentValue[]): SegmentValue[] {
  const keys = MODALITIES[m].segments.map((s) => s.key);
  return [...segs].sort((a, b) => keys.indexOf(a.key) - keys.indexOf(b.key));
}
function sortTiers(m: ModalityId, tiers: PrizeTier[]): PrizeTier[] {
  const ids = BET_RULES[m].tiers.map((t) => t.id);
  return [...tiers].sort((a, b) => ids.indexOf(a.tierId) - ids.indexOf(b.tierId));
}
