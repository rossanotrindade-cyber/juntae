import { MODALITY_IDS, MODALITIES } from "@/domain/modalities";
import { formatCivilDate } from "@/domain/format";
import { history } from "@/server/results/view";
import type { ContestOption } from "./conferir/Checker";

/** Opções de concurso por modalidade. `withNext` inclui o próximo sorteio (para cadastrar jogos ainda não sorteados). */
export async function contestOptions(withNext: boolean): Promise<Record<string, ContestOption[]>> {
  return Object.fromEntries(await Promise.all(MODALITY_IDS.map(async (id) => {
    const past = await history(id);
    const next = past[0]?.nextDraw;
    const list: ContestOption[] = past.map((c) => ({ number: c.number, label: `${c.number} · ${formatCivilDate(c.date)}` }));
    if (withNext && next) list.unshift({ number: next.number, label: `${next.number} · ${formatCivilDate(next.date)} (próximo sorteio)` });
    return [id, list] as const;
  })));
}

export const modalityNames = () => Object.fromEntries(MODALITY_IDS.map((id) => [id, MODALITIES[id].name]));
