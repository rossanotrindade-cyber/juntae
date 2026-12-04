import { describe, expect, it } from "vitest";
import { binomial, checkEntry, validateEntry, type GameEntry } from "@/domain/checking";
import { BET_RULES } from "@/domain/bet-rules";
import { MODALITY_IDS, type ModalityId } from "@/domain/modalities";
import type { SegmentValue } from "@/domain/draw";
import { CONTESTS } from "@/fixtures/contests";

const nums = (key: string, values: number[]): SegmentValue => ({ kind: "numbers", key, values });
const tiers = (r: ReturnType<typeof checkEntry>) => Object.fromEntries(r.wins.map((w) => [w.tierId, w.combinations]));

describe("binomial", () => {
  it("valores conhecidos", () => {
    expect(binomial(60, 6)).toBe(50063860);
    expect(binomial(25, 15)).toBe(3268760);
    expect(binomial(5, 7)).toBe(0);
  });
});

describe("todas as modalidades têm regras de aposta e faixas", () => {
  it.each(MODALITY_IDS)("%s", (id) => {
    expect(BET_RULES[id].tiers.length).toBeGreaterThan(0);
    expect(BET_RULES[id].verified).toBe(false); // até conferência oficial por operador
  });
});

describe("Mega-Sena", () => {
  const draw = [nums("dezenas", [5, 10, 15, 20, 25, 30])];
  it("aposta simples: 6, 5, 4 e menos acertos", () => {
    expect(tiers(checkEntry("mega-sena", { kind: "pick", numbers: [5, 10, 15, 20, 25, 30] }, draw))).toEqual({ "6": 1 });
    expect(tiers(checkEntry("mega-sena", { kind: "pick", numbers: [5, 10, 15, 20, 25, 31] }, draw))).toEqual({ "5": 1 });
    expect(tiers(checkEntry("mega-sena", { kind: "pick", numbers: [5, 10, 15, 20, 40, 41] }, draw))).toEqual({ "4": 1 });
    expect(checkEntry("mega-sena", { kind: "pick", numbers: [5, 10, 15, 40, 41, 42] }, draw).wins).toEqual([]);
  });
  it("aposta de 7 números com a sena: 1 sena + 6 quinas", () => {
    const r = checkEntry("mega-sena", { kind: "pick", numbers: [5, 10, 15, 20, 25, 30, 59] }, draw);
    expect(tiers(r)).toEqual({ "6": 1, "5": 6 });
    expect(r.matched.dezenas).toEqual([5, 10, 15, 20, 25, 30]);
  });
  it("aposta de 8 números com 5 acertos: 3 quinas e 15 quadras", () => {
    expect(tiers(checkEntry("mega-sena", { kind: "pick", numbers: [5, 10, 15, 20, 25, 50, 51, 52] }, draw))).toEqual({ "5": 3, "4": 15 });
  });
  it("valida antes de conferir", () => {
    expect(validateEntry("mega-sena", { kind: "pick", numbers: [1, 2, 3, 4, 5] })).not.toEqual([]);
    expect(validateEntry("mega-sena", { kind: "pick", numbers: Array.from({ length: 21 }, (_, i) => i + 1) })).not.toEqual([]);
    expect(() => checkEntry("mega-sena", { kind: "pick", numbers: [1, 1, 2, 3, 4, 5] }, draw)).toThrow(/inválido/);
  });
});

describe("Lotofácil, Quina", () => {
  it("Lotofácil 16 números com 15 acertos: 1×15 e 15×14", () => {
    const drawn = Array.from({ length: 15 }, (_, i) => i + 1);
    expect(tiers(checkEntry("lotofacil", { kind: "pick", numbers: [...drawn, 25] }, [nums("dezenas", drawn)]))).toEqual({ "15": 1, "14": 15 });
  });
  it("Quina: duque premia", () => {
    expect(tiers(checkEntry("quina", { kind: "pick", numbers: [1, 2, 70, 71, 72] }, [nums("dezenas", [1, 2, 3, 4, 5])]))).toEqual({ "2": 1 });
  });
});

describe("Lotomania (50 números, sem desdobramento)", () => {
  const drawn = Array.from({ length: 20 }, (_, i) => i); // 0..19
  it("20 acertos", () => {
    const bet = Array.from({ length: 50 }, (_, i) => i); // 0..49
    expect(tiers(checkEntry("lotomania", { kind: "pick", numbers: bet }, [nums("dezenas", drawn)]))).toEqual({ "20": 1 });
  });
  it("0 acertos também premia", () => {
    const bet = Array.from({ length: 50 }, (_, i) => i + 50); // 50..99
    expect(tiers(checkEntry("lotomania", { kind: "pick", numbers: bet }, [nums("dezenas", drawn)]))).toEqual({ "0": 1 });
  });
  it("exige exatamente 50", () => {
    expect(validateEntry("lotomania", { kind: "pick", numbers: [1, 2, 3] })).toContain("Números: marque exatamente 50");
  });
});

describe("Timemania e Dia de Sorte", () => {
  it("Timemania: 10 marcados, acertos pela interseção + Time do Coração", () => {
    const seg = [nums("dezenas", [1, 2, 3, 4, 5, 6, 7]), { kind: "team", key: "time", value: 9, name: "Clube Fictício nº 9" } as SegmentValue];
    const r = checkEntry("timemania", { kind: "pick", numbers: [1, 2, 3, 4, 5, 60, 61, 62, 63, 64], team: 9 }, seg);
    expect(tiers(r)).toEqual({ "5": 1, time: 1 });
    expect(validateEntry("timemania", { kind: "pick", numbers: [1, 2, 3, 4, 5, 60, 61, 62, 63, 64] })).toContain("Escolha o Time do Coração");
  });
  it("Dia de Sorte: Mês de Sorte é faixa independente", () => {
    const seg = [nums("dezenas", [1, 2, 3, 4, 5, 6, 7]), { kind: "month", key: "mes", value: 3 } as SegmentValue];
    expect(tiers(checkEntry("dia-de-sorte", { kind: "pick", numbers: [20, 21, 22, 23, 24, 25, 26], month: 3 }, seg))).toEqual({ mes: 1 });
  });
});

describe("Dupla Sena (dois sorteios)", () => {
  it("confere cada sorteio separadamente", () => {
    const seg = [nums("sorteio1", [1, 2, 3, 4, 5, 6]), nums("sorteio2", [1, 2, 3, 40, 41, 42])];
    const r = checkEntry("dupla-sena", { kind: "pick", numbers: [1, 2, 3, 4, 5, 6] }, seg);
    expect(tiers(r)).toEqual({ "sorteio1:6": 1, "sorteio2:3": 1 });
  });
});

describe("+Milionária (números + trevos)", () => {
  const seg = [nums("dezenas", [1, 2, 3, 4, 5, 6]), nums("trevos", [1, 2])];
  it("6 + 2 trevos", () => expect(tiers(checkEntry("mais-milionaria", { kind: "pick", numbers: [1, 2, 3, 4, 5, 6], clovers: [1, 2] }, seg))).toEqual({ "6+2": 1 }));
  it("6 + nenhum trevo cai em 6+1", () => expect(tiers(checkEntry("mais-milionaria", { kind: "pick", numbers: [1, 2, 3, 4, 5, 6], clovers: [5, 6] }, seg))).toEqual({ "6+1": 1 }));
  it("3 + 0 trevos não premia", () => expect(checkEntry("mais-milionaria", { kind: "pick", numbers: [1, 2, 3, 40, 41, 42], clovers: [5, 6] }, seg).wins).toEqual([]));
  it("2 + 1 trevo premia", () => expect(tiers(checkEntry("mais-milionaria", { kind: "pick", numbers: [1, 2, 40, 41, 42, 43], clovers: [1, 6] }, seg))).toEqual({ "2+1": 1 }));
  it("3 trevos marcados com 2 acertos: 1 combinação 6+2 e 2 combinações 6+1", () => {
    expect(tiers(checkEntry("mais-milionaria", { kind: "pick", numbers: [1, 2, 3, 4, 5, 6], clovers: [1, 2, 3] }, seg))).toEqual({ "6+2": 1, "6+1": 2 });
  });
  it("exige trevos", () => expect(validateEntry("mais-milionaria", { kind: "pick", numbers: [1, 2, 3, 4, 5, 6] })).not.toEqual([]));
});

describe("Super Sete (colunas)", () => {
  const seg = [{ kind: "columns", key: "colunas", values: [1, 2, 3, 4, 5, 6, 7] } as SegmentValue];
  it("7 colunas", () => expect(tiers(checkEntry("super-sete", { kind: "columns", columns: [[1], [2], [3], [4], [5], [6], [7]] }, seg))).toEqual({ "7": 1 }));
  it("coluna dupla gera combinações", () => {
    expect(tiers(checkEntry("super-sete", { kind: "columns", columns: [[1, 9], [2], [3], [4], [5], [6], [0]] }, seg))).toEqual({ "6": 1, "5": 1 });
  });
  it("limites por coluna", () => {
    expect(validateEntry("super-sete", { kind: "columns", columns: [[1, 2, 3, 4], [2], [3], [4], [5], [6], [7]] })).not.toEqual([]);
  });
});

describe("Federal (bilhete)", () => {
  const seg = [{ kind: "tickets", key: "bilhetes", values: ["11111", "22222", "33333", "44444", "55555"] } as SegmentValue];
  it("bilhete igual ao 3º prêmio", () => expect(tiers(checkEntry("federal", { kind: "ticket", ticket: "33333" }, seg))).toEqual({ premio3: 1 }));
  it("sem prêmio", () => expect(checkEntry("federal", { kind: "ticket", ticket: "12345" }, seg).wins).toEqual([]));
});

describe("Loteca (partidas, duplos e triplos)", () => {
  const outcomes = ["1", "X", "2", "1", "1", "X", "2", "2", "1", "X", "1", "2", "X", "1"] as const;
  const seg = [{ kind: "matches", key: "partidas", values: outcomes.map((o) => ({ home: "A", away: "B", outcome: o })) } as SegmentValue];
  it("14 acertos", () => {
    expect(tiers(checkEntry("loteca", { kind: "matches", picks: outcomes.map((o) => [o]) }, seg))).toEqual({ "14": 1 });
  });
  it("triplo numa partida errada em simples: 13 acertos", () => {
    const picks: GameEntry = { kind: "matches", picks: outcomes.map((o, i) => (i === 0 ? ["X"] : [o])) };
    expect(tiers(checkEntry("loteca", picks, seg))).toEqual({ "13": 1 });
  });
  it("duplo cobrindo o resultado gera 14 e 13", () => {
    const picks: GameEntry = { kind: "matches", picks: outcomes.map((o, i) => (i === 0 ? ["1", "X"] : [o])) };
    expect(tiers(checkEntry("loteca", picks, seg))).toEqual({ "14": 1, "13": 1 });
  });
});

describe("conferência contra fixtures (todas as modalidades)", () => {
  const entryFromContest = (id: ModalityId): GameEntry => {
    const c = CONTESTS[id][0]!;
    const rule = BET_RULES[id].rule;
    const seg = (k: string) => c.segments.find((s) => s.key === k)!;
    switch (rule.kind) {
      case "pick": {
        const drawKey = rule.draws?.[0] ?? "dezenas";
        const drawn = (seg(drawKey) as { values: number[] }).values;
        const fill = Array.from({ length: rule.max - rule.min + 1 }, (_, i) => rule.min + i).filter((n) => !drawn.includes(n));
        const numbers = [...drawn, ...fill].slice(0, rule.marks[0]);
        const extra: Partial<Extract<GameEntry, { kind: "pick" }>> = {};
        if (rule.clovers) extra.clovers = (seg("trevos") as { values: number[] }).values;
        if (rule.extra?.kind === "team") extra.team = (seg("time") as { value: number }).value;
        if (rule.extra?.kind === "month") extra.month = (seg("mes") as { value: number }).value;
        return { kind: "pick", numbers, ...extra };
      }
      case "columns": return { kind: "columns", columns: (seg("colunas") as { values: number[] }).values.map((d) => [d]) };
      case "ticket": return { kind: "ticket", ticket: (seg("bilhetes") as { values: string[] }).values[0]! };
      case "matches": return { kind: "matches", picks: (seg("partidas") as { values: { outcome: "1" }[] }).values.map((m) => [m.outcome]) };
    }
  };
  it.each(MODALITY_IDS)("%s: jogo idêntico ao resultado atinge a faixa principal", (id) => {
    const r = checkEntry(id, entryFromContest(id), CONTESTS[id][0]!.segments);
    expect(r.wins[0]?.tierId).toBe(BET_RULES[id].tiers[0]!.id.replace(/^(sorteio2)/, "sorteio1"));
  });
});
