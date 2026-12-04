import { describe, expect, it } from "vitest";
import { filteredEntries, fullWheel, randomEntry, MAX_WHEEL_COMBINATIONS, type RandomInt } from "@/domain/generator";
import { validateEntry } from "@/domain/checking";
import { cycles, parityDistribution, repeatsBetweenContests, topPairs } from "@/domain/stats";
import { makeBackup, mergeGames, parseBackup, visibleGames, type LocalGame } from "@/domain/sync";
import { entryToText } from "@/domain/entry-text";
import { MODALITY_IDS } from "@/domain/modalities";
import { mulberry32 } from "@/fixtures/rng";
import { contestHistory, type Contest } from "@/fixtures/contests";
import { ScanQuota, periodOf } from "@/server/scanner/quota";
import { mockOcr, sniffImageMime, MAX_UPLOAD_BYTES } from "@/server/scanner/ocr-mock";
import { GameStore } from "@/server/games/store";
import { gamesToTxt, textToPdf } from "@/server/games/export";
import { statsReport } from "@/server/stats/report";
import type { Game } from "@/domain/games";

const seeded = (seed: number): RandomInt => { const r = mulberry32(seed); return (max) => Math.floor(r() * max); };
const c = (number: number, values: number[]): Contest => ({ modality: "mega-sena", number, date: "2026-01-01", status: "published", segments: [{ key: "dezenas", kind: "numbers", values }], prizes: null, accumulated: false, nextDraw: null, source: "fixture-demo", fetchedAt: "", demo: true } as Contest);
const megaGame = (id: string, numbers = [1, 2, 3, 4, 5, 6]): Game => ({ id, modality: "mega-sena", entry: { kind: "pick", numbers }, firstContest: 100, contestsCount: 1 });

describe("gerador", () => {
  it("jogo aleatório é válido em todas as modalidades", () => {
    const rnd = seeded(7);
    for (const id of MODALITY_IDS) for (let i = 0; i < 20; i++) expect(validateEntry(id, randomEntry(id, rnd))).toEqual([]);
  });

  it("filtros respeitam fixos, excluídos, pares e soma, sem repetir combinações", () => {
    const r = filteredEntries("mega-sena", { fixed: [10], excluded: [1, 2, 3], evens: 3, sumMin: 150, sumMax: 220 }, 10, seeded(1));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const keys = new Set<string>();
    for (const e of r.entries) {
      if (e.kind !== "pick") throw new Error();
      expect(e.numbers).toContain(10);
      expect(e.numbers.some((n) => [1, 2, 3].includes(n))).toBe(false);
      expect(e.numbers.filter((n) => n % 2 === 0)).toHaveLength(3);
      const sum = e.numbers.reduce((s, n) => s + n, 0);
      expect(sum).toBeGreaterThanOrEqual(150); expect(sum).toBeLessThanOrEqual(220);
      keys.add(e.numbers.join());
    }
    expect(keys.size).toBe(10);
  });

  it("filtros impossíveis ou conflitantes são recusados com mensagem clara", () => {
    expect(filteredEntries("mega-sena", { fixed: [5], excluded: [5] }, 1)).toMatchObject({ ok: false });
    expect(filteredEntries("mega-sena", { sumMin: 400 }, 1, seeded(2))).toMatchObject({ ok: false, error: expect.stringContaining("Afrouxe") });
    expect(filteredEntries("mega-sena", {}, 11)).toMatchObject({ ok: false });
    expect(filteredEntries("super-sete", {}, 1)).toMatchObject({ ok: false });
  });

  it("desdobramento gera C(n,k) combinações, respeita limite e explica cobertura sem prometer vantagem", () => {
    const r = fullWheel("mega-sena", [1, 2, 3, 4, 5, 6, 7, 8]);
    expect(r.ok && r.wheel.combinations).toBe(28);
    expect(r.ok && r.wheel.coverage).toMatch(/não aumenta a chance/);
    expect(fullWheel("mega-sena", [1, 2, 3, 4, 5, 6, 7, 8, 9, 10])).toMatchObject({ ok: false, error: expect.stringContaining(String(MAX_WHEEL_COMBINATIONS)) });
    expect(fullWheel("mega-sena", [1, 2, 3])).toMatchObject({ ok: false });
    expect(fullWheel("mais-milionaria", [1, 2, 3, 4, 5, 6, 7])).toMatchObject({ ok: false });
  });
});

describe("estatísticas Plus", () => {
  const hist = [c(3, [1, 2, 3, 4, 5, 6]), c(2, [1, 2, 7, 8, 9, 10]), c(1, [1, 11, 12, 13, 14, 15])];
  it("pares/ímpares, repetidas e pares de números", () => {
    expect(parityDistribution(hist, "dezenas")).toEqual([{ evens: 2, contests: 1 }, { evens: 3, contests: 2 }]);
    expect(repeatsBetweenContests(hist, "dezenas")).toEqual([{ contest: 3, repeated: [1, 2] }, { contest: 2, repeated: [1] }]);
    expect(topPairs([c(2, [9, 1]), c(1, [1, 9])], "dezenas", 1)).toEqual([{ pair: [1, 9], count: 2 }]);
  });
  it("ciclo fecha quando todos os números saíram", () => {
    const small = [c(3, [1]), c(2, [2, 3]), c(1, [1, 2])];
    const r = cycles(small, "dezenas", 1, 3);
    expect(r.completed).toEqual([{ from: 1, to: 2, length: 2 }]);
    expect(r.current).toEqual({ from: 3, missing: [2, 3] });
  });
  it("janela Free é aplicada no servidor mesmo se pedirem mais; Plus vê tudo", () => {
    const h = contestHistory("mega-sena");
    const free = statsReport("mega-sena", h, "free", 30);
    expect(free.window).toBe(20);
    expect("plus" in free && free.plus).toBeNull();
    const plus = statsReport("mega-sena", h, "plus");
    expect(plus.window).toBe(h.length);
    expect("plus" in plus && plus.plus?.pairs.length).toBe(10);
    expect(statsReport("super-sete", contestHistory("super-sete"), "plus").supported).toBe(false);
  });
});

describe("cota de leituras (memória)", () => {
  it("Free 3/mês, idempotente, falha técnica não conta", () => {
    const q = new ScanQuota(() => Date.parse("2026-12-04T15:00:00Z"));
    const a = q.reserve("u", "free", "k1");
    expect(q.reserve("u", "free", "k1")).toMatchObject({ ok: true, replay: true, used: 1 });
    q.complete(a.ok ? a.reservation : (null as never));
    const b = q.reserve("u", "free", "k2");
    q.cancel(b.ok ? b.reservation : (null as never));
    q.reserve("u", "free", "k3"); q.reserve("u", "free", "k4");
    expect(q.reserve("u", "free", "k5")).toMatchObject({ ok: false, code: "quota_exceeded", used: 3, limit: 3 });
    expect(q.reserve("u", "plus", "k5")).toMatchObject({ ok: true, limit: 30 });
  });
  it("reservas concorrentes não ultrapassam o limite", async () => {
    const q = new ScanQuota();
    const results = await Promise.all(Array.from({ length: 10 }, (_, i) => Promise.resolve().then(() => q.reserve("u", "free", `key${i}`))));
    expect(results.filter((r) => r.ok)).toHaveLength(3);
  });
  it("mês civil de São Paulo, sem acúmulo", () => {
    expect(periodOf(new Date("2027-01-01T02:30:00Z"))).toBe("2026-12");
    expect(periodOf(new Date("2027-01-01T03:30:00Z"))).toBe("2027-01");
    let now = Date.parse("2026-12-31T20:00:00Z");
    const q = new ScanQuota(() => now);
    ["a", "b", "c"].forEach((k) => q.reserve("u", "free", `chave-${k}`));
    expect(q.reserve("u", "free", "chave-d").ok).toBe(false);
    now = Date.parse("2027-01-01T12:00:00Z");
    expect(q.reserve("u", "free", "chave-d")).toMatchObject({ ok: true, used: 1, limit: 3 });
  });
});

describe("OCR simulado e upload", () => {
  it("detecta o tipo real pelos bytes, não pela extensão", () => {
    expect(sniffImageMime(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(sniffImageMime(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe("image/png");
    expect(sniffImageMime(new TextEncoder().encode("RIFF0000WEBPVP8 "))).toBe("image/webp");
    expect(sniffImageMime(new TextEncoder().encode("<svg onload=alert(1)>"))).toBeNull();
    expect(MAX_UPLOAD_BYTES).toBe(8 * 1024 * 1024);
  });
  it("cobre os quatro desfechos e nunca completa números ilegíveis", () => {
    const kinds = new Set<string>();
    let illegible = 0;
    for (let i = 0; i < 300; i++) {
      const o = mockOcr(new Uint8Array([0xff, 0xd8, 0xff, i & 255, i >> 8]));
      kinds.add(o.kind);
      if (o.kind === "reading") {
        expect(o.warnings.join(" ")).toMatch(/simulada/);
        if (o.numbers.includes(null)) { illegible++; expect(o.confidence).toBeLessThan(0.7); }
        expect(mockOcr(new Uint8Array([0xff, 0xd8, 0xff, i & 255, i >> 8]))).toEqual(o);
      }
    }
    expect([...kinds].sort()).toEqual(["not_a_receipt", "reading", "technical_failure"]);
    expect(illegible).toBeGreaterThan(0);
  });
});

describe("jogos no servidor", () => {
  it("Free: 5 registros sem números; o 6º é bloqueado; excluir libera", () => {
    const s = new GameStore();
    for (let i = 0; i < 5; i++) expect(s.save("u", "free", megaGame(`game000${i}`)).ok).toBe(true);
    expect(s.list("u")[0]!.game).toBeUndefined();
    expect(s.save("u", "free", megaGame("game0005"))).toMatchObject({ ok: false, code: "limit_reached", count: 5, limit: 5 });
    expect(s.remove("u", "game0001")).toBe(true);
    expect(s.save("u", "free", megaGame("game0005")).ok).toBe(true);
  });
  it("Plus guarda backup; downgrade mantém tudo e bloqueia novas inclusões", () => {
    const s = new GameStore();
    for (let i = 0; i < 7; i++) s.save("u", "plus", megaGame(`plus000${i}`));
    expect(s.list("u")[0]!.game?.entry).toBeDefined();
    expect(s.save("u", "free", megaGame("plus0099"))).toMatchObject({ ok: false, code: "limit_reached" });
    expect(s.count("u")).toBe(7);
    expect(s.save("u", "free", megaGame("plus0001", [7, 8, 9, 10, 11, 12])).ok).toBe(true); // edição de existente
  });
  it("valida jogo, identificador e posse", () => {
    const s = new GameStore();
    expect(s.save("u", "plus", megaGame("game0001", [1, 2, 3]))).toMatchObject({ ok: false, code: "invalid_game" });
    expect(s.save("u", "plus", megaGame("x"))).toMatchObject({ ok: false, code: "invalid_game" });
    s.save("u", "plus", megaGame("game0002"));
    expect(s.save("outro", "plus", megaGame("game0002"))).toMatchObject({ ok: false, code: "conflict" });
    expect(s.remove("outro", "game0002")).toBe(false);
  });
});

describe("exportação, backup e sincronização", () => {
  it("TXT legível e PDF válido", () => {
    const txt = gamesToTxt([{ ...megaGame("game0001"), contestsCount: 3 }]);
    expect(txt).toMatch(/Mega-Sena \| concurso 100 a 102 \(Teimosinha\) \| 01 02 03 04 05 06/);
    const pdf = new TextDecoder("latin1").decode(textToPdf(txt));
    expect(pdf.startsWith("%PDF-1.4")).toBe(true);
    expect(pdf.trimEnd().endsWith("%%EOF")).toBe(true);
    expect(entryToText({ kind: "pick", numbers: [1], month: 3 })).toContain("Março");
  });
  const lg = (id: string, updatedAt: string, extra: Partial<LocalGame> = {}): LocalGame => ({ game: megaGame(id), source: "manual", createdAt: "2026-12-01T00:00:00Z", updatedAt, ...extra });
  it("fusão: versão mais nova vence e exclusão não ressuscita", () => {
    const merged = mergeGames(
      [lg("game0001", "2026-12-02T00:00:00Z"), lg("game0002", "2026-12-01T00:00:00Z", { deletedAt: "2026-12-03T00:00:00Z" })],
      [lg("game0001", "2026-12-01T00:00:00Z"), lg("game0002", "2026-12-02T00:00:00Z"), lg("game0003", "2026-12-01T00:00:00Z")],
    );
    expect(merged.find((g) => g.game.id === "game0001")!.updatedAt).toBe("2026-12-02T00:00:00Z");
    expect(visibleGames(merged).map((g) => g.game.id).sort()).toEqual(["game0001", "game0003"]);
  });
  it("backup ida e volta; arquivo estranho ou jogo inválido é rejeitado", () => {
    const b = makeBackup([lg("game0001", "2026-12-02T00:00:00Z"), lg("game0002", "2026-12-02T00:00:00Z", { deletedAt: "2026-12-03T00:00:00Z" })]);
    expect(b.games).toHaveLength(1);
    const back = parseBackup(JSON.stringify(b));
    expect(back).toMatchObject({ ok: true, rejected: 0 });
    expect(back.ok && back.games[0]!.source).toBe("importado");
    expect(parseBackup("{}")).toMatchObject({ ok: false });
    expect(parseBackup("não é json")).toMatchObject({ ok: false });
    const bad = { ...b, games: [...b.games, { ...b.games[0], game: { ...megaGame("game0009", [1, 2]) } }, { game: { id: "../x" } }] };
    expect(parseBackup(JSON.stringify(bad))).toMatchObject({ ok: true, rejected: 2 });
  });
});
