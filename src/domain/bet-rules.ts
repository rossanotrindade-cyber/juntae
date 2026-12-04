/**
 * Regras de APOSTA e FAIXAS DE PREMIAÇÃO por modalidade (Fase B).
 *
 * Status de verificação: `verified: false` em todas. As quantidades abaixo foram cruzadas com fontes
 * secundárias de 2026 (ver docs/regras-modalidades.md), mas a fonte oficial (loterias.caixa.gov.br) não
 * pôde ser consultada deste ambiente. Antes de produção, um operador precisa conferir e mudar `verified`
 * para true, registrando data e responsável. O app só CONFERE jogos; não registra nem vende apostas.
 */
import type { ModalityId } from "./modalities";

export interface PrizeTierRule {
  id: string;
  label: string;
}

export type BetRule =
  | {
      kind: "pick";
      /** Faixa de números marcáveis no volante. */
      min: number;
      max: number;
      /** Quantos números o jogador pode marcar (mín–máx). */
      marks: [number, number];
      /** Quantos números o sorteio retira (por sorteio). */
      drawn: number;
      /** Faixas por quantidade de acertos (em ordem de prêmio). */
      hitTiers: number[];
      /** Dupla Sena: conferido contra cada sorteio. */
      draws?: string[];
      /** +Milionária: trevos marcáveis e sorteados. */
      clovers?: { min: number; max: number; marks: [number, number]; drawn: number };
      /** Timemania / Dia de Sorte: palpite extra único. */
      extra?: { kind: "team" | "month"; label: string };
    }
  | { kind: "columns"; columns: number; digitsPerColumn: [number, number]; totalMarks: [number, number]; hitTiers: number[] }
  | { kind: "ticket"; digits: number; prizes: number }
  | { kind: "matches"; matches: number; hitTiers: number[] };

export interface ModalityBetRules {
  rule: BetRule;
  tiers: PrizeTierRule[];
  verified: boolean;
  rulesVersion: string;
}

const hits = (ns: number[], suffix = "") => ns.map((n) => ({ id: `${n}${suffix}`, label: `${n} acertos${suffix ? ` ${suffix}` : ""}` }));

export const BET_RULES: Record<ModalityId, ModalityBetRules> = {
  "mega-sena": {
    rule: { kind: "pick", min: 1, max: 60, marks: [6, 20], drawn: 6, hitTiers: [6, 5, 4] },
    tiers: hits([6, 5, 4]), verified: false, rulesVersion: "fase-b-1",
  },
  lotofacil: {
    rule: { kind: "pick", min: 1, max: 25, marks: [15, 20], drawn: 15, hitTiers: [15, 14, 13, 12, 11] },
    tiers: hits([15, 14, 13, 12, 11]), verified: false, rulesVersion: "fase-b-1",
  },
  quina: {
    rule: { kind: "pick", min: 1, max: 80, marks: [5, 15], drawn: 5, hitTiers: [5, 4, 3, 2] },
    tiers: hits([5, 4, 3, 2]), verified: false, rulesVersion: "fase-b-1",
  },
  lotomania: {
    rule: { kind: "pick", min: 0, max: 99, marks: [50, 50], drawn: 20, hitTiers: [20, 19, 18, 17, 16, 15, 0] },
    tiers: hits([20, 19, 18, 17, 16, 15, 0]), verified: false, rulesVersion: "fase-b-1",
  },
  timemania: {
    rule: { kind: "pick", min: 1, max: 80, marks: [10, 10], drawn: 7, hitTiers: [7, 6, 5, 4, 3], extra: { kind: "team", label: "Time do Coração" } },
    tiers: [...hits([7, 6, 5, 4, 3]), { id: "time", label: "Time do Coração" }], verified: false, rulesVersion: "fase-b-1",
  },
  "dupla-sena": {
    rule: { kind: "pick", min: 1, max: 50, marks: [6, 15], drawn: 6, hitTiers: [6, 5, 4, 3], draws: ["sorteio1", "sorteio2"] },
    tiers: ["sorteio1", "sorteio2"].flatMap((d, i) => [6, 5, 4, 3].map((n) => ({ id: `${d}:${n}`, label: `${i + 1}º sorteio — ${n} acertos` }))),
    verified: false, rulesVersion: "fase-b-1",
  },
  federal: {
    rule: { kind: "ticket", digits: 5, prizes: 5 },
    // Faixas complementares (aproximações, milhar, centena, dezena) ficam pendentes de confirmação oficial.
    tiers: [1, 2, 3, 4, 5].map((n) => ({ id: `premio${n}`, label: `${n}º prêmio` })), verified: false, rulesVersion: "fase-b-1",
  },
  loteca: {
    // Limites de duplos/triplos por volante: a confirmar na fonte oficial (não aplicados na Fase B).
    rule: { kind: "matches", matches: 14, hitTiers: [14, 13] },
    tiers: hits([14, 13]), verified: false, rulesVersion: "fase-b-1",
  },
  "dia-de-sorte": {
    rule: { kind: "pick", min: 1, max: 31, marks: [7, 15], drawn: 7, hitTiers: [7, 6, 5, 4], extra: { kind: "month", label: "Mês de Sorte" } },
    tiers: [...hits([7, 6, 5, 4]), { id: "mes", label: "Mês de Sorte" }], verified: false, rulesVersion: "fase-b-1",
  },
  "super-sete": {
    rule: { kind: "columns", columns: 7, digitsPerColumn: [1, 3], totalMarks: [7, 21], hitTiers: [7, 6, 5, 4, 3] },
    tiers: [7, 6, 5, 4, 3].map((n) => ({ id: `${n}`, label: `${n} colunas` })), verified: false, rulesVersion: "fase-b-1",
  },
  "mais-milionaria": {
    rule: { kind: "pick", min: 1, max: 50, marks: [6, 12], drawn: 6, hitTiers: [6, 5, 4, 3, 2], clovers: { min: 1, max: 6, marks: [2, 6], drawn: 2 } },
    tiers: [
      { id: "6+2", label: "6 acertos + 2 trevos" }, { id: "6+1", label: "6 acertos + 1 ou nenhum trevo" },
      { id: "5+2", label: "5 acertos + 2 trevos" }, { id: "5+1", label: "5 acertos + 1 ou nenhum trevo" },
      { id: "4+2", label: "4 acertos + 2 trevos" }, { id: "4+1", label: "4 acertos + 1 ou nenhum trevo" },
      { id: "3+2", label: "3 acertos + 2 trevos" }, { id: "3+1", label: "3 acertos + 1 trevo" },
      { id: "2+2", label: "2 acertos + 2 trevos" }, { id: "2+1", label: "2 acertos + 1 trevo" },
    ],
    verified: false, rulesVersion: "fase-b-1",
  },
};

export function tierLabel(modality: ModalityId, tierId: string): string {
  return BET_RULES[modality].tiers.find((t) => t.id === tierId)?.label ?? tierId;
}
