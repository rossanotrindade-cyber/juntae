import { describe, expect, it } from "vitest";
import { MODALITY_IDS, MODALITIES } from "@/domain/modalities";
import { validateDraw } from "@/domain/draw";
import { CONTESTS, CONTESTS_PER_MODALITY, contestHistory, latestContest, upcomingDraws } from "@/fixtures/contests";
import { POOLS } from "@/fixtures/pools";

describe("catálogo de modalidades", () => {
  it("cobre as 11 modalidades do escopo", () => {
    expect(MODALITY_IDS).toHaveLength(11);
    expect(MODALITY_IDS.map((id) => MODALITIES[id].name)).toEqual([
      "Mega-Sena", "Lotofácil", "Quina", "Lotomania", "Timemania", "Dupla Sena",
      "Federal", "Loteca", "Dia de Sorte", "Super Sete", "+Milionária",
    ]);
  });
});

describe("fixtures fictícias", () => {
  for (const id of MODALITY_IDS) {
    describe(id, () => {
      const list = CONTESTS[id];
      it(`tem ${CONTESTS_PER_MODALITY} concursos, todos rotulados como demo`, () => {
        expect(list).toHaveLength(CONTESTS_PER_MODALITY);
        for (const c of list) {
          expect(c.demo).toBe(true);
          expect(c.source).toBe("fixture-demo");
        }
      });
      it("todo resultado respeita as regras da modalidade", () => {
        for (const c of list) expect(validateDraw(id, c.segments), `concurso ${c.number}`).toEqual([]);
      });
      it("concursos são únicos, sequenciais e em ordem de data", () => {
        const numbers = list.map((c) => c.number);
        expect(new Set(numbers).size).toBe(numbers.length);
        numbers.slice(1).forEach((n, i) => expect(n).toBe(numbers[i]! + 1));
        list.slice(1).forEach((c, i) => expect(c.date > list[i]!.date).toBe(true));
      });
      it("rateio presente em todo concurso publicado; ausente quando pendente", () => {
        for (const c of list) {
          if (c.status === "published") expect(c.prizes?.length).toBeGreaterThan(0);
          else expect(c.prizes).toBeNull();
        }
      });
      it("só o último concurso tem próximo sorteio, posterior ao último", () => {
        const last = latestContest(id);
        expect(last.nextDraw).not.toBeNull();
        expect(last.nextDraw!.date > last.date).toBe(true);
        expect(list.slice(0, -1).every((c) => c.nextDraw === null)).toBe(true);
      });
    });
  }

  it("inclui cenários de resultado provisório e aguardando rateio", () => {
    const statuses = MODALITY_IDS.map((id) => latestContest(id).status);
    expect(statuses).toContain("provisional");
    expect(statuses).toContain("awaiting-prizes");
  });

  it("é determinística: semente fixa gera sempre os mesmos números", () => {
    const first = CONTESTS["mega-sena"][0]!.segments[0]!;
    expect(first.kind).toBe("numbers");
    expect(JSON.stringify(first)).toMatchInlineSnapshot(`"{"kind":"numbers","key":"dezenas","values":[3,22,33,36,41,54]}"`);
    expect(contestHistory("mega-sena")[0]).toEqual(latestContest("mega-sena"));
  });

  it("calendário traz um próximo sorteio por modalidade, em ordem", () => {
    const up = upcomingDraws();
    expect(up).toHaveLength(11);
    up.slice(1).forEach((d, i) => expect(d.date >= up[i]!.date).toBe(true));
  });

  it("bolões de demonstração são rotulados e não têm preço de cota", () => {
    for (const p of POOLS) {
      expect(p.demo).toBe(true);
      expect(Object.keys(p)).not.toContain("price");
    }
  });
});
