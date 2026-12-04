/**
 * Relatório estatístico descritivo de uma modalidade. A janela é decidida no servidor pelo plano:
 * Free = últimos 20 concursos; Plus = histórico completo disponível. Nada aqui prevê resultados.
 */
import { getModality, type ModalityId } from "@/domain/modalities";
import { PLAN_LIMITS, type PlanId } from "@/domain/plans";
import { cycles, frequencyTable, parityDistribution, repeatsBetweenContests, topPairs } from "@/domain/stats";
import type { Contest } from "@/fixtures/contests";

export function statsReport(modalityId: ModalityId, historyNewestFirst: Contest[], plan: PlanId, requestedWindow?: number) {
  const modality = getModality(modalityId)!;
  const spec = modality.segments.find((s) => s.kind === "numbers");
  const cap = Math.min(PLAN_LIMITS[plan].statsWindowContests, historyNewestFirst.length);
  const window = requestedWindow && Number.isInteger(requestedWindow) && requestedWindow > 0 ? Math.min(requestedWindow, cap) : cap;
  const base = {
    modality: modalityId, plan, window, maxWindow: cap, available: historyNewestFirst.length, demo: true,
    from: historyNewestFirst[window - 1]?.number ?? null, to: historyNewestFirst[0]?.number ?? null,
    notice: "Estatística descritiva do passado. Sorteios são independentes: nenhum número tem mais chance por ter saído mais ou menos.",
  };
  if (!spec || spec.kind !== "numbers") {
    return { ...base, supported: false as const, message: `As estatísticas de ${modality.name} têm formato próprio e chegam em uma próxima entrega.` };
  }
  const slice = historyNewestFirst.slice(0, window);
  const freq = frequencyTable(slice, spec.key, spec.min, spec.max);
  const parity = parityDistribution(slice, spec.key);
  const parityHistogram = Array.from({ length: spec.count + 1 }, (_, evens) => ({ evens, contests: parity.filter((p) => p.evens === evens).length }));
  const free = { supported: true as const, segment: { key: spec.key, label: spec.label, min: spec.min, max: spec.max, pad: spec.pad, count: spec.count }, frequency: freq.rows, parity: parityHistogram };
  if (plan !== "plus") return { ...base, ...free, plus: null };
  return {
    ...base, ...free,
    plus: {
      repeats: repeatsBetweenContests(slice, spec.key),
      pairs: topPairs(slice, spec.key, 10),
      cycles: cycles(slice, spec.key, spec.min, spec.max),
    },
  };
}
