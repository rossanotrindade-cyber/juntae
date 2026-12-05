/**
 * Ingestão e verificação de resultados (§8), independente da fonte.
 * Fase B: a única fonte é a de fixtures; o coletor real só existe após permissão documentada.
 *
 * Regras:
 *  - normaliza e VALIDA antes de publicar (quantidade, faixa, repetição, data, concurso);
 *  - nunca preenche ausências: sem rateio → status "awaiting-prizes" e prizes = null;
 *  - deduplica (mesmo conteúdo = "unchanged");
 *  - completar rateio de um concurso pendente é automático;
 *  - alterar números de um concurso já publicado exige revisão de operador e gera revisão auditável;
 *  - toda revisão aplicada dispara reprocessamento idempotente das conferências.
 */
import { validateDraw, type SegmentValue } from "./draw";
import { MODALITIES, type ModalityId } from "./modalities";
import type { Contest, ContestStatus, PrizeTier } from "@/fixtures/contests";

export interface RawResult {
  modality: string;
  contest: number | string;
  date: string; // "dd/mm/aaaa" ou "aaaa-mm-dd"
  status?: ContestStatus;
  segments: { key: string; values?: unknown[]; value?: unknown; name?: string }[];
  prizes?: { tierId: string; tier: string; winners: number | string; amountEach: number | string }[] | null;
  nextDraw?: Contest["nextDraw"];
}

export type Actor = { kind: "collector" } | { kind: "operator"; id: string };

export interface ResultRevision {
  modality: ModalityId;
  contest: number;
  at: string;
  actor: Actor;
  reason: string;
  before: string; // hash
  after: string; // hash
}

export type UpsertOutcome =
  | { outcome: "inserted" | "unchanged" | "prizes-completed" | "revised"; contest: Contest }
  | { outcome: "needs-review"; pendingId: string }
  | { outcome: "rejected"; errors: string[] };

/* ------------------------------ normalização ------------------------------ */

function toIsoDate(d: string): string | null {
  const br = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(d.trim());
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d.trim());
  const [y, m, day] = br ? [br[3], br[2], br[1]] : iso ? [iso[1], iso[2], iso[3]] : [];
  if (!y) return null;
  const dt = new Date(`${y}-${m}-${day}T12:00:00Z`);
  return dt.toISOString().slice(0, 10) === `${y}-${m}-${day}` ? `${y}-${m}-${day}` : null;
}

const toInt = (v: unknown): number => (typeof v === "number" ? v : typeof v === "string" && /^\s*\d+\s*$/.test(v) ? Number(v) : NaN);

export function normalize(raw: RawResult, fetchedAt: string, source: Contest["source"] = "fixture-demo"): { contest?: Contest; errors: string[] } {
  const errors: string[] = [];
  const modality = MODALITIES[raw.modality as ModalityId];
  if (!modality) return { errors: [`Modalidade desconhecida: ${raw.modality}`] };
  const number = toInt(raw.contest);
  if (!Number.isInteger(number) || number < 1) errors.push("Número de concurso inválido");
  const date = toIsoDate(raw.date);
  if (!date) errors.push("Data inválida");

  const segments: SegmentValue[] = [];
  for (const spec of modality.segments) {
    const r = raw.segments.find((s) => s.key === spec.key);
    if (!r) { errors.push(`${spec.label}: ausente`); continue; }
    switch (spec.kind) {
      case "numbers": segments.push({ kind: "numbers", key: spec.key, values: (r.values ?? []).map(toInt).sort((a, b) => a - b) }); break;
      case "columns": segments.push({ kind: "columns", key: spec.key, values: (r.values ?? []).map(toInt) }); break;
      case "tickets": segments.push({ kind: "tickets", key: spec.key, values: (r.values ?? []).map((v) => String(v).trim()) }); break;
      case "month": segments.push({ kind: "month", key: spec.key, value: toInt(r.value) }); break;
      case "team": segments.push({ kind: "team", key: spec.key, value: toInt(r.value), name: String(r.name ?? "").trim() }); break;
      case "matches": segments.push({ kind: "matches", key: spec.key, values: (r.values ?? []) as never }); break;
    }
  }
  if (errors.length) return { errors };
  errors.push(...validateDraw(modality.id, segments));

  let prizes: PrizeTier[] | null = null;
  if (raw.prizes && raw.prizes.length) {
    prizes = raw.prizes.map((p) => ({ tierId: p.tierId, tier: p.tier, winners: toInt(p.winners), amountEach: Number(p.amountEach) }));
    if (prizes.some((p) => !Number.isInteger(p.winners) || p.winners < 0 || !Number.isFinite(p.amountEach) || p.amountEach < 0)) errors.push("Rateio inválido");
  }
  if (errors.length) return { errors };

  const status: ContestStatus = raw.status === "provisional" ? "provisional" : prizes ? "published" : "awaiting-prizes";
  return {
    errors,
    contest: {
      modality: modality.id, number, date: date!, status, segments, prizes,
      accumulated: !!prizes && prizes[0]?.winners === 0,
      nextDraw: raw.nextDraw ?? null, source, fetchedAt, demo: source === "fixture-demo",
    },
  };
}

/* ------------------------------ repositório ------------------------------- */

export function drawHash(c: Pick<Contest, "date" | "segments">): string {
  return JSON.stringify([c.date, c.segments]);
}

export interface PendingReview { id: string; incoming: Contest; current: Contest; reason: string }

/** Repositório em memória (dev/testes). Supabase implementará a mesma interface com transações. */
export class InMemoryResultsRepository {
  private contests = new Map<string, Contest>();
  readonly revisions: ResultRevision[] = [];
  readonly pending = new Map<string, PendingReview>();
  private listeners: ((c: Contest) => void)[] = [];
  private seq = 0;

  constructor(private now: () => Date = () => new Date()) {}

  onPublished(fn: (c: Contest) => void) { this.listeners.push(fn); }
  private emit(c: Contest) { this.listeners.forEach((fn) => fn(c)); }
  private k(m: ModalityId, n: number) { return `${m}:${n}`; }

  get(m: ModalityId, n: number) { return this.contests.get(this.k(m, n)); }
  list(m: ModalityId) { return [...this.contests.values()].filter((c) => c.modality === m).sort((a, b) => b.number - a.number); }

  upsert(incoming: Contest, actor: Actor, reason = "ingestão"): UpsertOutcome {
    const key = this.k(incoming.modality, incoming.number);
    const current = this.contests.get(key);
    if (!current) {
      this.contests.set(key, incoming);
      if (incoming.status !== "provisional") this.emit(incoming);
      return { outcome: "inserted", contest: incoming };
    }
    const drawChanged = drawHash(current) !== drawHash(incoming);
    if (!drawChanged) {
      const becamePublished = current.status !== "published" && incoming.status === "published";
      const confirmed = current.status === "provisional" && incoming.status !== "provisional";
      if (!becamePublished && !confirmed && JSON.stringify(current.prizes) === JSON.stringify(incoming.prizes)) return { outcome: "unchanged", contest: current };
      // Nunca regredir: rateio publicado não volta a pendente por uma leitura incompleta.
      const merged: Contest = { ...current, ...incoming, prizes: incoming.prizes ?? current.prizes, status: incoming.prizes || current.prizes ? "published" : incoming.status };
      this.contests.set(key, merged);
      this.emit(merged);
      return { outcome: "prizes-completed", contest: merged };
    }
    // Provisório pode ser corrigido pelo coletor; publicado exige operador.
    if (actor.kind === "collector" && current.status !== "provisional") {
      const id = `rev-${++this.seq}`;
      this.pending.set(id, { id, incoming, current, reason });
      return { outcome: "needs-review", pendingId: id };
    }
    return this.applyRevision(current, incoming, actor, reason);
  }

  approve(pendingId: string, operatorId: string): UpsertOutcome {
    const p = this.pending.get(pendingId);
    if (!p) return { outcome: "rejected", errors: ["Revisão inexistente"] };
    this.pending.delete(pendingId);
    return this.applyRevision(p.current, p.incoming, { kind: "operator", id: operatorId }, p.reason);
  }

  private applyRevision(current: Contest, incoming: Contest, actor: Actor, reason: string): UpsertOutcome {
    this.revisions.push({
      modality: current.modality, contest: current.number, at: this.now().toISOString(),
      actor, reason, before: drawHash(current), after: drawHash(incoming),
    });
    this.contests.set(this.k(current.modality, current.number), incoming);
    if (incoming.status !== "provisional") this.emit(incoming);
    return { outcome: "revised", contest: incoming };
  }
}

/* ------------------------------ execução/job ------------------------------ */

export interface IngestionRun {
  startedAt: string;
  finishedAt: string;
  counts: Record<UpsertOutcome["outcome"], number>;
  errors: { contest: string; errors: string[] }[];
}

export function ingest(repo: InMemoryResultsRepository, raws: RawResult[], fetchedAt: string, actor: Actor = { kind: "collector" }): IngestionRun {
  const startedAt = new Date().toISOString();
  const counts: IngestionRun["counts"] = { inserted: 0, unchanged: 0, "prizes-completed": 0, revised: 0, "needs-review": 0, rejected: 0 };
  const errors: IngestionRun["errors"] = [];
  for (const raw of raws) {
    const { contest, errors: errs } = normalize(raw, fetchedAt);
    if (!contest) { counts.rejected++; errors.push({ contest: `${raw.modality}#${raw.contest}`, errors: errs }); continue; }
    counts[repo.upsert(contest, actor).outcome]++;
  }
  return { startedAt, finishedAt: new Date().toISOString(), counts, errors };
}

/** Retry com backoff exponencial e timeout por tentativa. `sleep` injetável para testes. */
export async function withRetry<T>(
  fn: (signal: AbortSignal) => Promise<T>,
  opts: { retries: number; baseMs: number; maxMs: number; timeoutMs: number; sleep?: (ms: number) => Promise<void> },
): Promise<T> {
  const sleep = opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  let lastErr: unknown;
  for (let attempt = 0; attempt <= opts.retries; attempt++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs);
    try {
      return await fn(ctrl.signal);
    } catch (e) {
      lastErr = e;
      if (attempt < opts.retries) await sleep(Math.min(opts.maxMs, opts.baseMs * 2 ** attempt));
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastErr;
}
