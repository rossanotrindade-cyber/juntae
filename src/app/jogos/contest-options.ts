import { MODALITY_IDS, MODALITIES } from "@/domain/modalities";
import { formatCivilDate } from "@/domain/format";
import { CONTESTS } from "@/fixtures/contests";
import type { ContestOption } from "./conferir/Checker";

/** Opções de concurso por modalidade. `withNext` inclui o próximo sorteio (para cadastrar jogos ainda não sorteados). */
export function contestOptions(withNext: boolean): Record<string, ContestOption[]> {
  return Object.fromEntries(MODALITY_IDS.map((id) => {
    const past = [...CONTESTS[id]].reverse();
    const next = past[0]?.nextDraw;
    const list: ContestOption[] = past.map((c) => ({ number: c.number, label: `${c.number} · ${formatCivilDate(c.date)}` }));
    if (withNext && next) list.unshift({ number: next.number, label: `${next.number} · ${formatCivilDate(next.date)} (próximo sorteio)` });
    return [id, list];
  }));
}

export const modalityNames = () => Object.fromEntries(MODALITY_IDS.map((id) => [id, MODALITIES[id].name]));
