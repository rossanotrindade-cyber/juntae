/**
 * FIXTURES FICTÍCIAS — Fase A.
 * Nenhum número, data, concurso ou valor aqui corresponde a sorteios reais. Todos os registros carregam
 * `demo: true` e `source: "fixture-demo"`, e a interface exibe o selo "Dados fictícios".
 * Geração determinística (semente por modalidade) para que testes e screenshots sejam reprodutíveis.
 */
import type { MatchResult, SegmentValue } from "@/domain/draw";
import { MODALITIES, MODALITY_IDS, type ModalityId, type SegmentSpec } from "@/domain/modalities";
import { mulberry32, pickDistinct, seedFrom } from "./rng";

export type ContestStatus = "published" | "provisional" | "awaiting-prizes";

export interface PrizeTier {
  tier: string;
  winners: number;
  /** Valor por ganhador em BRL. 0 com winners 0 = acumulou nesta faixa. */
  amountEach: number;
}

export interface Contest {
  modality: ModalityId;
  number: number;
  date: string; // AAAA-MM-DD (data civil, America/Sao_Paulo)
  status: ContestStatus;
  segments: SegmentValue[];
  prizes: PrizeTier[] | null; // null = rateio ainda não disponível
  accumulated: boolean;
  nextDraw: { number: number; date: string; estimatedPrize: number } | null;
  source: "fixture-demo";
  fetchedAt: string; // instante ISO com fuso
  demo: true;
}

/** Data de referência fixa do conjunto fictício (não é "hoje"). */
export const FIXTURE_REFERENCE_DATE = "2026-12-03";
export const FIXTURE_FETCHED_AT = "2026-12-03T21:40:00-03:00";
export const CONTESTS_PER_MODALITY = 30;

const PRIZE_TIERS: Record<ModalityId, string[]> = {
  "mega-sena": ["6 acertos", "5 acertos", "4 acertos"],
  lotofacil: ["15 acertos", "14 acertos", "13 acertos", "12 acertos", "11 acertos"],
  quina: ["5 acertos", "4 acertos", "3 acertos", "2 acertos"],
  lotomania: ["20 acertos", "19 acertos", "18 acertos", "17 acertos", "16 acertos", "15 acertos", "0 acertos"],
  timemania: ["7 acertos", "6 acertos", "5 acertos", "4 acertos", "3 acertos", "Time do Coração"],
  "dupla-sena": ["1º sorteio — 6 acertos", "1º sorteio — 5 acertos", "2º sorteio — 6 acertos", "2º sorteio — 5 acertos"],
  federal: ["1º prêmio", "2º prêmio", "3º prêmio", "4º prêmio", "5º prêmio"],
  loteca: ["14 acertos", "13 acertos"],
  "dia-de-sorte": ["7 acertos", "6 acertos", "5 acertos", "4 acertos", "Mês de Sorte"],
  "super-sete": ["7 colunas", "6 colunas", "5 colunas", "4 colunas", "3 colunas"],
  "mais-milionaria": ["6 + 2 trevos", "6 + 1 ou 0 trevo", "5 + 2 trevos", "5 + 1 ou 0 trevo", "4 + 2 trevos"],
};

/** Intervalo fictício entre concursos (dias) — apenas para espaçar as datas de demonstração. */
const DAYS_BETWEEN: Record<ModalityId, number> = {
  "mega-sena": 2, lotofacil: 1, quina: 1, lotomania: 2, timemania: 2, "dupla-sena": 2,
  federal: 3, loteca: 7, "dia-de-sorte": 2, "super-sete": 2, "mais-milionaria": 3,
};

const FIRST_NUMBER: Record<ModalityId, number> = {
  "mega-sena": 1001, lotofacil: 2001, quina: 3001, lotomania: 4001, timemania: 5001, "dupla-sena": 6001,
  federal: 7001, loteca: 801, "dia-de-sorte": 901, "super-sete": 501, "mais-milionaria": 301,
};

const FICTIONAL_CLUBS = [
  "Atlético Aurora", "Esporte Clube Brisa", "União Cerrado", "Real Dunas", "Estrela do Vale",
  "Ferroviário Ipê", "Grêmio Jangada", "Náutico Lagoa", "Operário Mandacaru", "Sport Pantanal",
  "Tupã Futebol", "Vila Serra", "Clube Buriti", "Associação Maré", "Bandeirante Sol",
  "Clube Carnaúba",
];

function addDays(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function buildSegment(spec: SegmentSpec, rand: () => number): SegmentValue {
  switch (spec.kind) {
    case "numbers":
      return { kind: "numbers", key: spec.key, values: pickDistinct(rand, spec.count, spec.min, spec.max) };
    case "columns":
      return { kind: "columns", key: spec.key, values: Array.from({ length: spec.columns }, () => spec.min + Math.floor(rand() * (spec.max - spec.min + 1))) };
    case "tickets":
      return { kind: "tickets", key: spec.key, values: Array.from({ length: spec.count }, () => String(Math.floor(rand() * 10 ** spec.digits)).padStart(spec.digits, "0")) };
    case "month":
      return { kind: "month", key: spec.key, value: 1 + Math.floor(rand() * 12) };
    case "team": {
      const value = 1 + Math.floor(rand() * spec.teams);
      return { kind: "team", key: spec.key, value, name: `Clube Fictício nº ${value}` };
    }
    case "matches": {
      const values: MatchResult[] = Array.from({ length: spec.count }, (_, i) => {
        const home = FICTIONAL_CLUBS[(i * 2) % FICTIONAL_CLUBS.length]!;
        const away = FICTIONAL_CLUBS[(i * 2 + 1 + Math.floor(rand() * 3)) % FICTIONAL_CLUBS.length]!;
        const r = rand();
        return { home, away, outcome: r < 0.45 ? "1" : r < 0.72 ? "X" : "2" };
      });
      return { kind: "matches", key: spec.key, values };
    }
  }
}

function buildPrizes(modality: ModalityId, rand: () => number): { prizes: PrizeTier[]; accumulated: boolean } {
  const tiers = PRIZE_TIERS[modality];
  const accumulated = modality !== "federal" && rand() < 0.6;
  const prizes = tiers.map((tier, i) => {
    if (i === 0 && accumulated) return { tier, winners: 0, amountEach: 0 };
    const scale = 10 ** Math.max(1, 6 - i);
    const winners = i === 0 ? 1 + Math.floor(rand() * 2) : Math.floor(rand() * 40 * (i + 1) ** 2) + 1;
    const amountEach = Math.round((scale * (1 + rand() * 8)) / winners * 100) / 100;
    return { tier, winners, amountEach: Math.max(amountEach, 5) };
  });
  return { prizes, accumulated };
}

function buildModalityHistory(modality: ModalityId): Contest[] {
  const rand = mulberry32(seedFrom(`juntae-demo:${modality}`));
  const spec = MODALITIES[modality];
  const step = DAYS_BETWEEN[modality];
  const contests: Contest[] = [];
  for (let i = 0; i < CONTESTS_PER_MODALITY; i++) {
    const offset = CONTESTS_PER_MODALITY - 1 - i;
    const number = FIRST_NUMBER[modality] + i;
    const date = addDays(FIXTURE_REFERENCE_DATE, -offset * step);
    const segments = spec.segments.map((s) => buildSegment(s, rand));
    const { prizes, accumulated } = buildPrizes(modality, rand);
    contests.push({
      modality, number, date, status: "published", segments, prizes, accumulated,
      nextDraw: null, source: "fixture-demo", fetchedAt: FIXTURE_FETCHED_AT, demo: true,
    });
  }
  const last = contests[contests.length - 1]!;
  last.nextDraw = {
    number: last.number + 1,
    date: addDays(last.date, step),
    estimatedPrize: Math.round((1 + rand() * 9) * 10 ** (modality === "federal" ? 5 : 6)),
  };
  // Cenários de estado exigidos pelo superprompt (§8): provisório e aguardando rateio.
  if (modality === "mega-sena") { last.status = "provisional"; last.prizes = null; }
  if (modality === "quina" || modality === "loteca") { last.status = "awaiting-prizes"; last.prizes = null; }
  return contests;
}

export const CONTESTS: Record<ModalityId, Contest[]> = Object.fromEntries(
  MODALITY_IDS.map((id) => [id, buildModalityHistory(id)]),
) as Record<ModalityId, Contest[]>;

export function latestContest(modality: ModalityId): Contest {
  const list = CONTESTS[modality];
  return list[list.length - 1]!;
}

/** Histórico do mais recente para o mais antigo. */
export function contestHistory(modality: ModalityId): Contest[] {
  return [...CONTESTS[modality]].reverse();
}

/** Próximos sorteios (calendário), ordenados por data. */
export function upcomingDraws() {
  return MODALITY_IDS.map((id) => ({ modality: id, ...latestContest(id).nextDraw! })).sort((a, b) =>
    a.date === b.date ? a.modality.localeCompare(b.modality) : a.date.localeCompare(b.date),
  );
}
