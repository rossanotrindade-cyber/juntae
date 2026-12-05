/**
 * Execução do coletor: para cada modalidade busca o último concurso e completa o histórico recente
 * que ainda falta (poucos concursos por execução, para não sobrecarregar a fonte).
 * Uma modalidade que falha não impede as outras.
 */
import { MODALITY_IDS, type ModalityId } from "@/domain/modalities";
import { normalize } from "@/domain/ingestion";
import type { Contest } from "@/fixtures/contests";
import { parseCaixa, type CaixaFetcher } from "./caixa";
import type { ResultsRepo, SyncRun } from "./repo";

export interface SyncOptions {
  modalities?: ModalityId[];
  /** Quantos concursos anteriores manter no histórico (busca só os que faltam). */
  historyDepth?: number;
  /** Limite de buscas de histórico por modalidade nesta execução. */
  backfillPerRun?: number;
  now?: () => Date;
}

/** published: concursos mais recentes que acabaram de ficar com rateio completo (geram aviso). */
export interface SyncReport extends SyncRun { published: Contest[] }

export async function syncResults(repo: ResultsRepo, fetcher: CaixaFetcher, opts: SyncOptions = {}): Promise<SyncReport> {
  const now = opts.now ?? (() => new Date());
  const depth = opts.historyDepth ?? 30;
  const perRun = opts.backfillPerRun ?? 5;
  const startedAt = now().toISOString();
  const counts: SyncRun["counts"] = { inserted: 0, unchanged: 0, updated: 0, conflict: 0, rejected: 0, failed: 0 };
  const errors: SyncRun["errors"] = [];
  const published: Contest[] = [];

  const store = async (modality: ModalityId, number: number | undefined) => {
    let json;
    try { json = await fetcher(modality, number); } catch (e) {
      counts.failed++; errors.push({ modality, contest: number, message: `fonte indisponível (${(e as Error).message})` });
      return null;
    }
    const { contest, errors: errs } = normalize(parseCaixa(modality, json), now().toISOString(), "caixa");
    if (!contest) { counts.rejected++; errors.push({ modality, contest: json.numero, message: errs.join("; ") }); return null; }
    const before = await repo.get(modality, contest.number);
    const r = await repo.upsert(contest);
    counts[r]++;
    if (r === "conflict") errors.push({ modality, contest: contest.number, message: "números diferentes do resultado já guardado; mantido o anterior para revisão" });
    const after = r === "inserted" || r === "updated" ? await repo.get(modality, contest.number) : undefined;
    // Aviso só para o concurso mais recente (histórico antigo completado não gera notificação).
    const recent = after && now().getTime() - Date.parse(`${after.date}T23:59:59-03:00`) < 2 * 86_400_000;
    if (number === undefined && after && recent && after.status === "published" && before?.status !== "published") published.push(after);
    return contest;
  };

  for (const modality of opts.modalities ?? MODALITY_IDS) {
    const latest = await store(modality, undefined);
    if (!latest) continue;
    const have = new Set(await repo.numbers(modality));
    const missing: number[] = [];
    for (let n = latest.number - 1; n > Math.max(0, latest.number - depth) && missing.length < perRun; n--) if (!have.has(n)) missing.push(n);
    // Concursos recentes ainda sem rateio também são buscados de novo.
    const pending = (await repo.history(modality, 3)).filter((c) => c.status !== "published" && c.number !== latest.number).map((c) => c.number);
    for (const n of [...pending, ...missing]) await store(modality, n);
  }

  const run: SyncRun = { startedAt, finishedAt: now().toISOString(), counts, errors };
  await repo.recordRun(run);
  return { ...run, published };
}
