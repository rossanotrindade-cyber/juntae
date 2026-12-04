import { describe, expect, it } from "vitest";
import { AwardLedger, aggregateStatus, checkGame, contestsOf, validateGame, type Game } from "@/domain/games";
import { InMemoryResultsRepository, ingest, normalize, withRetry, type RawResult } from "@/domain/ingestion";
import type { Contest } from "@/fixtures/contests";

const FETCHED = "2026-12-04T10:00:00-03:00";
const megaRaw = (contest: number, values: (number | string)[], prizes: RawResult["prizes"] = null, extra: Partial<RawResult> = {}): RawResult => ({
  modality: "mega-sena", contest, date: "05/12/2026", segments: [{ key: "dezenas", values }], prizes, ...extra,
});
const PRIZES = [
  { tierId: "6", tier: "6 acertos", winners: 0, amountEach: 0 },
  { tierId: "5", tier: "5 acertos", winners: 10, amountEach: "40000.50" },
  { tierId: "4", tier: "4 acertos", winners: 1000, amountEach: 800 },
];

describe("normalização e validação na ingestão", () => {
  it("normaliza strings, ordena dezenas e converte data dd/mm/aaaa", () => {
    const { contest, errors } = normalize(megaRaw(2000, ["60", 5, "01", 33, 12, 45]), FETCHED);
    expect(errors).toEqual([]);
    expect(contest!.date).toBe("2026-12-05");
    expect((contest!.segments[0] as { values: number[] }).values).toEqual([1, 5, 12, 33, 45, 60]);
    expect(contest!.status).toBe("awaiting-prizes");
    expect(contest!.prizes).toBeNull(); // nunca inventa rateio
  });
  it.each([
    ["faixa", megaRaw(1, [1, 2, 3, 4, 5, 61])],
    ["repetidos", megaRaw(1, [1, 1, 3, 4, 5, 6])],
    ["quantidade", megaRaw(1, [1, 2, 3])],
    ["data impossível", megaRaw(1, [1, 2, 3, 4, 5, 6], null, { date: "31/02/2026" })],
    ["concurso", megaRaw(0, [1, 2, 3, 4, 5, 6])],
    ["modalidade", { ...megaRaw(1, [1, 2, 3, 4, 5, 6]), modality: "loto-x" }],
    ["segmento ausente", { ...megaRaw(1, []), segments: [] }],
  ])("rejeita %s", (_, raw) => {
    expect(normalize(raw as RawResult, FETCHED).contest).toBeUndefined();
  });
});

describe("repositório de resultados: dedup, rateio e revisões", () => {
  it("insere, deduplica e completa rateio sem regredir", () => {
    const repo = new InMemoryResultsRepository();
    const run1 = ingest(repo, [megaRaw(2000, [1, 2, 3, 4, 5, 6]), megaRaw(2000, [1, 2, 3, 4, 5, 6])], FETCHED);
    expect(run1.counts).toMatchObject({ inserted: 1, unchanged: 1 });
    const run2 = ingest(repo, [megaRaw(2000, [1, 2, 3, 4, 5, 6], PRIZES)], FETCHED);
    expect(run2.counts["prizes-completed"]).toBe(1);
    expect(repo.get("mega-sena", 2000)!.status).toBe("published");
    // leitura posterior sem rateio não apaga o rateio publicado
    const run3 = ingest(repo, [megaRaw(2000, [1, 2, 3, 4, 5, 6])], FETCHED);
    expect(run3.counts.unchanged + run3.counts["prizes-completed"]).toBe(1);
    expect(repo.get("mega-sena", 2000)!.prizes).not.toBeNull();
  });

  it("coletor não altera números publicados: vai para revisão de operador, auditada", () => {
    const repo = new InMemoryResultsRepository(() => new Date("2026-12-05T23:00:00Z"));
    ingest(repo, [megaRaw(2000, [1, 2, 3, 4, 5, 6], PRIZES)], FETCHED);
    const run = ingest(repo, [megaRaw(2000, [1, 2, 3, 4, 5, 7], PRIZES)], FETCHED);
    expect(run.counts["needs-review"]).toBe(1);
    expect((repo.get("mega-sena", 2000)!.segments[0] as { values: number[] }).values).toContain(6);
    const [pendingId] = [...repo.pending.keys()];
    expect(repo.approve(pendingId!, "op-1").outcome).toBe("revised");
    expect(repo.revisions).toHaveLength(1);
    expect(repo.revisions[0]).toMatchObject({ contest: 2000, actor: { kind: "operator", id: "op-1" }, at: "2026-12-05T23:00:00.000Z" });
    expect(repo.revisions[0]!.before).not.toBe(repo.revisions[0]!.after);
  });

  it("resultado provisório pode ser corrigido pelo coletor e não dispara conferência", () => {
    const repo = new InMemoryResultsRepository();
    const published: number[] = [];
    repo.onPublished((c) => published.push(c.number));
    ingest(repo, [megaRaw(2001, [1, 2, 3, 4, 5, 6], null, { status: "provisional" })], FETCHED);
    expect(published).toEqual([]);
    const run = ingest(repo, [megaRaw(2001, [1, 2, 3, 4, 5, 9], null, { status: "provisional" })], FETCHED);
    expect(run.counts.revised).toBe(1);
    ingest(repo, [megaRaw(2001, [1, 2, 3, 4, 5, 9], PRIZES)], FETCHED);
    expect(published).toEqual([2001]);
  });
});

describe("jogos, Teimosinha e premiações sem duplicidade", () => {
  const game: Game = { id: "g1", modality: "mega-sena", entry: { kind: "pick", numbers: [1, 2, 3, 4, 5, 60] }, firstContest: 2000, contestsCount: 3 };

  it("Teimosinha cobre concursos distintos e consecutivos", () => {
    expect(contestsOf(game)).toEqual([2000, 2001, 2002]);
    expect(validateGame({ ...game, contestsCount: 0 })).not.toEqual([]);
    expect(validateGame({ ...game, contestsCount: 13 })).not.toEqual([]);
    expect(validateGame(game)).toEqual([]);
  });

  it("estados: aguardando sorteio, aguardando rateio, prêmio identificado, sem prêmio", () => {
    const repo = new InMemoryResultsRepository();
    ingest(repo, [
      megaRaw(2000, [1, 2, 3, 4, 5, 6], PRIZES), // 5 acertos, com rateio
      megaRaw(2001, [1, 2, 3, 4, 40, 41]), // 4 acertos, sem rateio
    ], FETCHED);
    const find = (n: number) => repo.get("mega-sena", n);
    const checks = checkGame(game, find);
    expect(checks.map((c) => c.status)).toEqual(["premio-identificado", "aguardando-rateio", "aguardando-sorteio"]);
    expect(checks[0]!.awards[0]).toMatchObject({ tierId: "5", amount: 40000.5 });
    expect(checks[1]!.awards[0]).toMatchObject({ tierId: "4", amount: null });
    expect(aggregateStatus(checks)).toBe("premio-identificado");
    const none = checkGame({ ...game, entry: { kind: "pick", numbers: [50, 51, 52, 53, 54, 55] }, contestsCount: 1 }, find);
    expect(none[0]!.status).toBe("conferido-sem-premio");
  });

  it("resultado provisório nunca gera prêmio", () => {
    const provisional = { status: "provisional", segments: [{ kind: "numbers", key: "dezenas", values: [1, 2, 3, 4, 5, 60] }] } as unknown as Contest;
    expect(checkGame({ ...game, contestsCount: 1 }, () => provisional)[0]!.status).toBe("aguardando-sorteio");
  });

  it("reprocessar é idempotente e correção substitui premiação do concurso", () => {
    const repo = new InMemoryResultsRepository();
    const ledger = new AwardLedger();
    const reprocess = (c: Contest) => {
      if (c.modality !== game.modality || !contestsOf(game).includes(c.number)) return;
      for (const check of checkGame(game, (n) => repo.get("mega-sena", n))) if (check.contest === c.number) ledger.apply(check);
    };
    repo.onPublished(reprocess);
    ingest(repo, [megaRaw(2000, [1, 2, 3, 4, 5, 6], PRIZES)], FETCHED);
    expect(ledger.list()).toHaveLength(1);
    // reprocessar várias vezes não duplica
    reprocess(repo.get("mega-sena", 2000)!);
    reprocess(repo.get("mega-sena", 2000)!);
    expect(ledger.list()).toHaveLength(1);
    expect(ledger.totalIdentified()).toBe(40000.5);
    // correção auditada: agora o jogo tem só 4 acertos → premiação trocada, não somada
    ingest(repo, [megaRaw(2000, [1, 2, 3, 4, 30, 31], PRIZES)], FETCHED, { kind: "operator", id: "op-1" });
    expect(ledger.list().map((a) => a.tierId)).toEqual(["4"]);
    expect(ledger.totalIdentified()).toBe(800);
  });
});

describe("retry com backoff", () => {
  it("tenta de novo com espera exponencial e desiste no limite", async () => {
    const waits: number[] = [];
    let calls = 0;
    const ok = await withRetry(async () => { if (++calls < 3) throw new Error("falha"); return "ok"; }, { retries: 4, baseMs: 100, maxMs: 1000, timeoutMs: 50, sleep: async (ms) => { waits.push(ms); } });
    expect(ok).toBe("ok");
    expect(waits).toEqual([100, 200]);
    await expect(withRetry(async () => { throw new Error("sempre"); }, { retries: 2, baseMs: 100, maxMs: 150, timeoutMs: 50, sleep: async (ms) => { waits.push(ms); } })).rejects.toThrow("sempre");
    expect(waits.slice(2)).toEqual([100, 150]);
  });
});
