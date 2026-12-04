/**
 * Geradores de jogos (§4 Análises). Aleatório uniforme dentro das regras; filtros e desdobramentos (Plus).
 * Nenhum gerador aumenta a chance de acerto: todas as combinações válidas têm a mesma probabilidade.
 * Desdobramentos documentam combinação e cobertura condicional e são limitados para não incentivar
 * aumento de apostas.
 */
import { BET_RULES } from "./bet-rules";
import { binomial, type GameEntry } from "./checking";
import type { ModalityId } from "./modalities";

export type RandomInt = (maxExclusive: number) => number;

/** Inteiro uniforme via crypto (sem viés de módulo). */
export const cryptoRandomInt: RandomInt = (max) => {
  const limit = Math.floor(0x100000000 / max) * max;
  const buf = new Uint32Array(1);
  for (;;) {
    globalThis.crypto.getRandomValues(buf);
    if (buf[0]! < limit) return buf[0]! % max;
  }
};

function sample(pool: number[], k: number, rnd: RandomInt): number[] {
  const a = [...pool];
  for (let i = 0; i < k; i++) {
    const j = i + rnd(a.length - i);
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a.slice(0, k).sort((x, y) => x - y);
}

const range = (min: number, max: number) => Array.from({ length: max - min + 1 }, (_, i) => min + i);

/** Jogo aleatório simples (quantidade mínima de marcações), uniforme. Free. */
export function randomEntry(modality: ModalityId, rnd: RandomInt = cryptoRandomInt): GameEntry {
  const { rule } = BET_RULES[modality];
  switch (rule.kind) {
    case "pick": {
      const e: GameEntry = { kind: "pick", numbers: sample(range(rule.min, rule.max), rule.marks[0], rnd) };
      if (rule.clovers) e.clovers = sample(range(rule.clovers.min, rule.clovers.max), rule.clovers.marks[0], rnd);
      if (rule.extra?.kind === "team") e.team = 1 + rnd(80);
      if (rule.extra?.kind === "month") e.month = 1 + rnd(12);
      return e;
    }
    case "columns": return { kind: "columns", columns: Array.from({ length: rule.columns }, () => [rnd(10)]) };
    case "ticket": return { kind: "ticket", ticket: Array.from({ length: rule.digits }, () => rnd(10)).join("") };
    case "matches": return { kind: "matches", picks: Array.from({ length: rule.matches }, () => [(["1", "X", "2"] as const)[rnd(3)]!]) };
  }
}

export interface PickFilters {
  fixed?: number[];
  excluded?: number[];
  /** Quantidade exata de números pares no jogo. */
  evens?: number;
  sumMin?: number;
  sumMax?: number;
}

export type GenResult = { ok: true; entries: GameEntry[] } | { ok: false; error: string };

export const MAX_GENERATED = 10;
export const MAX_WHEEL_COMBINATIONS = 84; // ex.: 9 números em jogos de 6

/** Gerador com filtros (Plus): só modalidades de números. Amostragem por rejeição com limite. */
export function filteredEntries(modality: ModalityId, filters: PickFilters, count: number, rnd: RandomInt = cryptoRandomInt): GenResult {
  const { rule } = BET_RULES[modality];
  if (rule.kind !== "pick") return { ok: false, error: "Filtros disponíveis apenas para modalidades de números" };
  if (!Number.isInteger(count) || count < 1 || count > MAX_GENERATED) return { ok: false, error: `Gere de 1 a ${MAX_GENERATED} jogos por vez` };
  const k = rule.marks[0];
  const fixed = [...new Set(filters.fixed ?? [])];
  const excluded = new Set(filters.excluded ?? []);
  if ([...fixed, ...excluded].some((n) => !Number.isInteger(n) || n < rule.min || n > rule.max)) return { ok: false, error: `Use números de ${rule.min} a ${rule.max}` };
  if (fixed.some((n) => excluded.has(n))) return { ok: false, error: "Um número não pode ser fixo e excluído ao mesmo tempo" };
  if (fixed.length > k) return { ok: false, error: `No máximo ${k} números fixos` };
  const pool = range(rule.min, rule.max).filter((n) => !excluded.has(n) && !fixed.includes(n));
  if (pool.length < k - fixed.length) return { ok: false, error: "Exclusões demais para completar o jogo" };
  if (filters.evens !== undefined && (filters.evens < 0 || filters.evens > k)) return { ok: false, error: `Pares: de 0 a ${k}` };

  const accept = (nums: number[]) => {
    const evens = nums.filter((n) => n % 2 === 0).length;
    const sum = nums.reduce((s, n) => s + n, 0);
    return (filters.evens === undefined || evens === filters.evens) && (filters.sumMin === undefined || sum >= filters.sumMin) && (filters.sumMax === undefined || sum <= filters.sumMax);
  };
  const entries: GameEntry[] = [];
  const seen = new Set<string>();
  for (let attempt = 0; attempt < 20_000 && entries.length < count; attempt++) {
    const nums = [...fixed, ...sample(pool, k - fixed.length, rnd)].sort((a, b) => a - b);
    const key = nums.join(",");
    if (seen.has(key) || !accept(nums)) continue;
    seen.add(key);
    const base = randomEntry(modality, rnd) as Extract<GameEntry, { kind: "pick" }>;
    entries.push({ ...base, numbers: nums });
  }
  if (entries.length < count) return { ok: false, error: "Não encontramos jogos que atendam a todos os filtros. Afrouxe algum critério." };
  return { ok: true, entries };
}

export interface Wheel {
  entries: GameEntry[];
  combinations: number;
  /** Explicação objetiva da cobertura condicional, sem promessa de vantagem. */
  coverage: string;
}

/**
 * Desdobramento completo (Plus): todas as combinações simples dos números escolhidos.
 * Cobertura condicional: SE k dos números sorteados estiverem entre os escolhidos, alguma combinação
 * terá exatamente min(k, tamanho do jogo) acertos. Não muda a probabilidade de cada combinação.
 */
export function fullWheel(modality: ModalityId, chosen: number[]): { ok: true; wheel: Wheel } | { ok: false; error: string } {
  const { rule } = BET_RULES[modality];
  if (rule.kind !== "pick" || rule.clovers || rule.extra || rule.marks[0] === rule.marks[1]) {
    return { ok: false, error: "Desdobramento disponível para Mega-Sena, Lotofácil, Quina e Dupla Sena" };
  }
  const k = rule.marks[0];
  const set = [...new Set(chosen)].sort((a, b) => a - b);
  if (set.length !== chosen.length) return { ok: false, error: "Há números repetidos" };
  if (set.some((n) => !Number.isInteger(n) || n < rule.min || n > rule.max)) return { ok: false, error: `Use números de ${rule.min} a ${rule.max}` };
  if (set.length <= k) return { ok: false, error: `Escolha mais de ${k} números` };
  const total = binomial(set.length, k);
  if (total > MAX_WHEEL_COMBINATIONS) return { ok: false, error: `Esse desdobramento geraria ${total} jogos. O limite é ${MAX_WHEEL_COMBINATIONS}.` };
  const entries: GameEntry[] = [];
  const combo: number[] = [];
  const walk = (start: number) => {
    if (combo.length === k) { entries.push({ kind: "pick", numbers: [...combo] }); return; }
    for (let i = start; i < set.length; i++) { combo.push(set[i]!); walk(i + 1); combo.pop(); }
  };
  walk(0);
  return {
    ok: true,
    wheel: {
      entries, combinations: total,
      coverage: `${total} combinações de ${k} números a partir dos ${set.length} escolhidos. Se ${k} números sorteados estiverem entre os escolhidos, uma das combinações terá ${k} acertos. Isso não aumenta a chance de cada combinação.`,
    },
  };
}
