import { describe, expect, it } from "vitest";
import { normalize } from "@/domain/ingestion";
import { parseCaixa } from "@/server/results/caixa";
import { espelhoParaCaixa, type EspelhoJson } from "@/server/results/espelho";
import type { ModalityId } from "@/domain/modalities";

const prem = (n: number) => Array.from({ length: n }, (_, i) => ({ faixa: i + 1, ganhadores: i, valorPremio: 10 * (i + 1) }));
const base = (o: Partial<EspelhoJson>): EspelhoJson => ({ data: "04/12/2026", proximoConcurso: 2, dataProximoConcurso: "07/12/2026", valorEstimadoProximoConcurso: 1_000_000, trevos: [], timeCoracao: null, mesSorte: null, ...o });

// Valores reais da loteriascaixa-api em 05/12/2026.
const amostras: [ModalityId, EspelhoJson][] = [
  ["mega-sena", base({ concurso: 3094, data: "03/12/2026", dezenas: ["01", "09", "17", "22", "28", "53"], premiacoes: prem(3) })],
  ["dupla-sena", base({ concurso: 3040, dezenas: ["01", "07", "28", "32", "40", "43", "08", "14", "31", "37", "42", "50"], premiacoes: prem(8) })],
  ["super-sete", base({ concurso: 930, dezenas: ["4", "0", "5", "0", "4", "4", "2"], premiacoes: prem(5) })],
  ["mais-milionaria", base({ concurso: 413, dezenas: ["02", "06", "25", "26", "38", "39"], trevos: ["1", "5"], premiacoes: prem(10) })],
  ["timemania", base({ concurso: 2476, data: "03/12/2026", dezenas: ["06", "25", "29", "34", "53", "59", "69"], timeCoracao: "AMERICA /MG", premiacoes: prem(6) })],
  ["dia-de-sorte", base({ concurso: 1364, dezenas: ["02", "04", "05", "09", "13", "26", "30"], mesSorte: "Dezembro", premiacoes: prem(5) })],
  ["federal", base({ concurso: 6020, dezenas: ["059034", "013010", "009991", "059398", "078711"], premiacoes: prem(5) })],
];

describe("fonte alternativa (loteriascaixa-api)", () => {
  it.each(amostras)("%s passa pela mesma validação e vira resultado real", (m, j) => {
    const { contest, errors } = normalize(parseCaixa(m, espelhoParaCaixa(m, j)), "2026-12-05T12:00:00Z", "caixa");
    expect(errors).toEqual([]);
    expect(contest?.number).toBe(j.concurso);
    expect(contest?.demo).toBe(false);
    expect(contest?.status).toBe("published");
    expect(contest?.nextDraw).toEqual({ number: 2, date: "2026-12-07", estimatedPrize: 1_000_000 });
  });

  it("separa os dois sorteios da Dupla Sena", () => {
    const c = normalize(parseCaixa("dupla-sena", espelhoParaCaixa("dupla-sena", amostras[1]![1])), "2026-12-05T12:00:00Z", "caixa").contest!;
    expect(c.segments.map((s) => ("values" in s ? s.values : []))).toEqual([[1, 7, 28, 32, 40, 43], [8, 14, 31, 37, 42, 50]]);
  });

  it("rejeita resposta incompleta em vez de adivinhar", () => {
    const { contest } = normalize(parseCaixa("mega-sena", espelhoParaCaixa("mega-sena", base({ concurso: 3094, dezenas: ["01", "09"] }))), "2026-12-05T12:00:00Z", "caixa");
    expect(contest).toBeUndefined();
  });
});
