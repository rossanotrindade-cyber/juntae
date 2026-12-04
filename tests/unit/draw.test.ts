import { describe, expect, it } from "vitest";
import { validateDraw, type SegmentValue } from "@/domain/draw";

const mega = (values: number[]): SegmentValue[] => [{ kind: "numbers", key: "dezenas", values }];

describe("validateDraw", () => {
  it("aceita Mega-Sena válida", () => {
    expect(validateDraw("mega-sena", mega([1, 7, 23, 34, 45, 60]))).toEqual([]);
  });
  it("recusa quantidade errada, fora da faixa e repetidos", () => {
    expect(validateDraw("mega-sena", mega([1, 2, 3, 4, 5]))).not.toEqual([]);
    expect(validateDraw("mega-sena", mega([0, 2, 3, 4, 5, 6]))).not.toEqual([]);
    expect(validateDraw("mega-sena", mega([1, 2, 3, 4, 5, 61]))).not.toEqual([]);
    expect(validateDraw("mega-sena", mega([1, 1, 3, 4, 5, 6]))).not.toEqual([]);
  });
  it("Lotomania aceita 00", () => {
    const values = Array.from({ length: 20 }, (_, i) => i * 5);
    expect(validateDraw("lotomania", [{ kind: "numbers", key: "dezenas", values }])).toEqual([]);
  });
  it("Dupla Sena exige os dois sorteios", () => {
    expect(validateDraw("dupla-sena", mega([1, 2, 3, 4, 5, 6]))).not.toEqual([]);
  });
  it("+Milionária valida trevos (1–6, distintos)", () => {
    const base: SegmentValue = { kind: "numbers", key: "dezenas", values: [1, 2, 3, 4, 5, 6] };
    expect(validateDraw("mais-milionaria", [base, { kind: "numbers", key: "trevos", values: [2, 5] }])).toEqual([]);
    expect(validateDraw("mais-milionaria", [base, { kind: "numbers", key: "trevos", values: [5, 5] }])).not.toEqual([]);
    expect(validateDraw("mais-milionaria", [base, { kind: "numbers", key: "trevos", values: [2, 7] }])).not.toEqual([]);
  });
  it("Super Sete permite algarismos repetidos entre colunas, mas não fora de 0–9", () => {
    expect(validateDraw("super-sete", [{ kind: "columns", key: "colunas", values: [1, 1, 1, 0, 9, 9, 3] }])).toEqual([]);
    expect(validateDraw("super-sete", [{ kind: "columns", key: "colunas", values: [1, 1, 1, 0, 9, 10, 3] }])).not.toEqual([]);
  });
  it("Federal exige bilhetes de 5 algarismos", () => {
    expect(validateDraw("federal", [{ kind: "tickets", key: "bilhetes", values: ["00001", "12345", "99999", "54321", "10000"] }])).toEqual([]);
    expect(validateDraw("federal", [{ kind: "tickets", key: "bilhetes", values: ["1", "12345", "99999", "54321", "10000"] }])).not.toEqual([]);
  });
  it("Dia de Sorte valida mês", () => {
    const d: SegmentValue = { kind: "numbers", key: "dezenas", values: [1, 2, 3, 4, 5, 6, 31] };
    expect(validateDraw("dia-de-sorte", [d, { kind: "month", key: "mes", value: 12 }])).toEqual([]);
    expect(validateDraw("dia-de-sorte", [d, { kind: "month", key: "mes", value: 13 }])).not.toEqual([]);
  });
  it("Loteca exige 14 partidas com 1, X ou 2", () => {
    const m = (o: string) => ({ home: "A", away: "B", outcome: o as "1" });
    expect(validateDraw("loteca", [{ kind: "matches", key: "partidas", values: Array.from({ length: 14 }, () => m("X")) }])).toEqual([]);
    expect(validateDraw("loteca", [{ kind: "matches", key: "partidas", values: Array.from({ length: 14 }, () => m("3")) }])).not.toEqual([]);
  });
  it("Timemania exige time da lista", () => {
    const d: SegmentValue = { kind: "numbers", key: "dezenas", values: [1, 2, 3, 4, 5, 6, 80] };
    expect(validateDraw("timemania", [d, { kind: "team", key: "time", value: 10, name: "Clube" }])).toEqual([]);
    expect(validateDraw("timemania", [d, { kind: "team", key: "time", value: 81, name: "Clube" }])).not.toEqual([]);
  });
});
