/**
 * Catálogo das 11 modalidades e suas regras de sorteio.
 *
 * IMPORTANTE (Fase A): as regras abaixo descrevem a estrutura do SORTEIO para renderizar e validar
 * fixtures fictícias. Faixas de aposta, preços e faixas de premiação oficiais devem ser confirmadas na
 * fonte oficial vigente antes da Fase B (ver docs/pendencias.md). O campo `rulesVersion` permite versionar.
 */

export const MODALITY_IDS = [
  "mega-sena",
  "lotofacil",
  "quina",
  "lotomania",
  "timemania",
  "dupla-sena",
  "federal",
  "loteca",
  "dia-de-sorte",
  "super-sete",
  "mais-milionaria",
] as const;

export type ModalityId = (typeof MODALITY_IDS)[number];

/** Especificação de um segmento do resultado de um sorteio. */
export type SegmentSpec =
  | { kind: "numbers"; key: string; label: string; count: number; min: number; max: number; pad: number }
  | { kind: "columns"; key: string; label: string; columns: number; min: number; max: number }
  | { kind: "tickets"; key: string; label: string; count: number; digits: number }
  | { kind: "month"; key: string; label: string }
  | { kind: "team"; key: string; label: string; teams: number }
  | { kind: "matches"; key: string; label: string; count: number };

export interface Modality {
  id: ModalityId;
  name: string;
  /** Monograma autoral usado no avatar da modalidade (não reproduz marcas oficiais). */
  monogram: string;
  /** Cor de destaque autoral, derivada da paleta Juntaê. */
  accent: string;
  rulesVersion: string;
  segments: SegmentSpec[];
  /** Descrição curta, neutra, sem promessa de ganho. */
  summary: string;
}

export const MONTHS_PT = [
  "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro",
] as const;

export const MODALITIES: Record<ModalityId, Modality> = {
  "mega-sena": {
    id: "mega-sena", name: "Mega-Sena", monogram: "MS", accent: "#1346A0", rulesVersion: "fase-a-1",
    summary: "6 dezenas sorteadas entre 01 e 60.",
    segments: [{ kind: "numbers", key: "dezenas", label: "Dezenas", count: 6, min: 1, max: 60, pad: 2 }],
  },
  lotofacil: {
    id: "lotofacil", name: "Lotofácil", monogram: "LF", accent: "#7C3AED", rulesVersion: "fase-a-1",
    summary: "15 dezenas sorteadas entre 01 e 25.",
    segments: [{ kind: "numbers", key: "dezenas", label: "Dezenas", count: 15, min: 1, max: 25, pad: 2 }],
  },
  quina: {
    id: "quina", name: "Quina", monogram: "QN", accent: "#0E7490", rulesVersion: "fase-a-1",
    summary: "5 dezenas sorteadas entre 01 e 80.",
    segments: [{ kind: "numbers", key: "dezenas", label: "Dezenas", count: 5, min: 1, max: 80, pad: 2 }],
  },
  lotomania: {
    id: "lotomania", name: "Lotomania", monogram: "LM", accent: "#C2410C", rulesVersion: "fase-a-1",
    summary: "20 dezenas sorteadas entre 00 e 99.",
    segments: [{ kind: "numbers", key: "dezenas", label: "Dezenas", count: 20, min: 0, max: 99, pad: 2 }],
  },
  timemania: {
    id: "timemania", name: "Timemania", monogram: "TM", accent: "#15803D", rulesVersion: "fase-a-1",
    summary: "7 dezenas entre 01 e 80 e um Time do Coração.",
    segments: [
      { kind: "numbers", key: "dezenas", label: "Dezenas", count: 7, min: 1, max: 80, pad: 2 },
      { kind: "team", key: "time", label: "Time do Coração", teams: 80 },
    ],
  },
  "dupla-sena": {
    id: "dupla-sena", name: "Dupla Sena", monogram: "DS", accent: "#BE123C", rulesVersion: "fase-a-1",
    summary: "Dois sorteios de 6 dezenas entre 01 e 50 no mesmo concurso.",
    segments: [
      { kind: "numbers", key: "sorteio1", label: "1º sorteio", count: 6, min: 1, max: 50, pad: 2 },
      { kind: "numbers", key: "sorteio2", label: "2º sorteio", count: 6, min: 1, max: 50, pad: 2 },
    ],
  },
  federal: {
    id: "federal", name: "Federal", monogram: "FD", accent: "#334155", rulesVersion: "fase-a-1",
    summary: "5 bilhetes de 5 algarismos, um para cada prêmio principal.",
    segments: [{ kind: "tickets", key: "bilhetes", label: "Bilhetes premiados", count: 5, digits: 5 }],
  },
  loteca: {
    id: "loteca", name: "Loteca", monogram: "LT", accent: "#B45309", rulesVersion: "fase-a-1",
    summary: "14 partidas com resultado de coluna 1, empate (X) ou coluna 2.",
    segments: [{ kind: "matches", key: "partidas", label: "Partidas", count: 14 }],
  },
  "dia-de-sorte": {
    id: "dia-de-sorte", name: "Dia de Sorte", monogram: "DD", accent: "#A16207", rulesVersion: "fase-a-1",
    summary: "7 dezenas entre 01 e 31 e um Mês de Sorte.",
    segments: [
      { kind: "numbers", key: "dezenas", label: "Dezenas", count: 7, min: 1, max: 31, pad: 2 },
      { kind: "month", key: "mes", label: "Mês de Sorte" },
    ],
  },
  "super-sete": {
    id: "super-sete", name: "Super Sete", monogram: "S7", accent: "#4D7C0F", rulesVersion: "fase-a-1",
    summary: "7 colunas, um algarismo de 0 a 9 sorteado por coluna.",
    segments: [{ kind: "columns", key: "colunas", label: "Colunas", columns: 7, min: 0, max: 9 }],
  },
  "mais-milionaria": {
    id: "mais-milionaria", name: "+Milionária", monogram: "+M", accent: "#1E3A8A", rulesVersion: "fase-a-1",
    summary: "6 dezenas entre 01 e 50 e 2 trevos entre 1 e 6.",
    segments: [
      { kind: "numbers", key: "dezenas", label: "Dezenas", count: 6, min: 1, max: 50, pad: 2 },
      { kind: "numbers", key: "trevos", label: "Trevos", count: 2, min: 1, max: 6, pad: 1 },
    ],
  },
};

export function getModality(id: string): Modality | undefined {
  return (MODALITY_IDS as readonly string[]).includes(id) ? MODALITIES[id as ModalityId] : undefined;
}

export const MODALITY_LIST: Modality[] = MODALITY_IDS.map((id) => MODALITIES[id]);
