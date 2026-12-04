/**
 * Motor de conferência por modalidade. Puro e determinístico.
 * Resultado indicativo: não comprova posse do bilhete nem direito ao recebimento do prêmio.
 *
 * Apostas com mais marcações que o mínimo (ex.: 8 números na Mega-Sena) equivalem a várias combinações
 * simples. Para cada faixa contamos quantas combinações simples a atingem — é assim que a premiação é
 * apurada por combinação, sem prometer nada além do que o resultado mostra.
 */
import { BET_RULES, tierLabel } from "./bet-rules";
import type { MatchOutcome, SegmentValue } from "./draw";
import type { ModalityId } from "./modalities";

export type GameEntry =
  | { kind: "pick"; numbers: number[]; clovers?: number[]; team?: number; month?: number }
  | { kind: "columns"; columns: number[][] }
  | { kind: "ticket"; ticket: string }
  | { kind: "matches"; picks: MatchOutcome[][] };

export interface TierWin {
  tierId: string;
  label: string;
  /** Quantidade de combinações simples que atingem a faixa. */
  combinations: number;
}

export interface CheckResult {
  /** Acertos legíveis por segmento, ex.: { dezenas: [3, 15] }. */
  matched: Record<string, (number | string)[]>;
  wins: TierWin[];
}

/* ------------------------------- utilidades ------------------------------- */

export function binomial(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  k = Math.min(k, n - k);
  let r = 1;
  for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i;
  return Math.round(r);
}

/**
 * Apostas simples (de `simple` números, o mínimo do volante) contidas numa aposta de `marked` números
 * que têm exatamente `k` acertos, dado `h` acertos totais. Aposta simples → 1 se k === h.
 */
function combosWithHits(marked: number, h: number, simple: number, k: number): number {
  return binomial(h, k) * binomial(marked - h, simple - k);
}

/** Distribuição de acertos por coluna/partida (cada posição escolhe 1 opção entre as marcadas). */
function positionalDistribution(positions: { size: number; hit: boolean }[]): number[] {
  let dist = [1];
  for (const p of positions) {
    const next = new Array(dist.length + 1).fill(0);
    dist.forEach((ways, k) => {
      next[k] += ways * (p.size - (p.hit ? 1 : 0));
      if (p.hit) next[k + 1] += ways;
    });
    dist = next;
  }
  return dist; // dist[k] = combinações com k acertos
}

const isInt = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n);

/* -------------------------------- validação ------------------------------- */

export function validateEntry(modality: ModalityId, entry: GameEntry): string[] {
  const { rule } = BET_RULES[modality];
  const errors: string[] = [];
  const checkSet = (values: number[], min: number, max: number, marks: [number, number], label: string) => {
    if (values.length < marks[0] || values.length > marks[1]) {
      errors.push(marks[0] === marks[1] ? `${label}: marque exatamente ${marks[0]}` : `${label}: marque de ${marks[0]} a ${marks[1]}`);
    }
    if (values.some((n) => !isInt(n) || n < min || n > max)) errors.push(`${label}: use números de ${min} a ${max}`);
    if (new Set(values).size !== values.length) errors.push(`${label}: há números repetidos`);
  };

  switch (rule.kind) {
    case "pick": {
      if (entry.kind !== "pick") return ["Tipo de jogo incompatível com a modalidade"];
      checkSet(entry.numbers, rule.min, rule.max, rule.marks, "Números");
      if (rule.clovers) checkSet(entry.clovers ?? [], rule.clovers.min, rule.clovers.max, rule.clovers.marks, "Trevos");
      else if (entry.clovers?.length) errors.push("Esta modalidade não tem trevos");
      if (rule.extra?.kind === "team" && !(isInt(entry.team) && entry.team >= 1 && entry.team <= 80)) errors.push("Escolha o Time do Coração");
      if (rule.extra?.kind === "month" && !(isInt(entry.month) && entry.month >= 1 && entry.month <= 12)) errors.push("Escolha o Mês de Sorte");
      break;
    }
    case "columns": {
      if (entry.kind !== "columns") return ["Tipo de jogo incompatível com a modalidade"];
      if (entry.columns.length !== rule.columns) errors.push(`Preencha as ${rule.columns} colunas`);
      entry.columns.forEach((col, i) => {
        if (col.length < rule.digitsPerColumn[0] || col.length > rule.digitsPerColumn[1]) errors.push(`Coluna ${i + 1}: marque de ${rule.digitsPerColumn[0]} a ${rule.digitsPerColumn[1]} algarismos`);
        if (col.some((d) => !isInt(d) || d < 0 || d > 9)) errors.push(`Coluna ${i + 1}: algarismos de 0 a 9`);
        if (new Set(col).size !== col.length) errors.push(`Coluna ${i + 1}: algarismo repetido`);
      });
      const total = entry.columns.reduce((s, c) => s + c.length, 0);
      if (total < rule.totalMarks[0] || total > rule.totalMarks[1]) errors.push(`Total de marcações entre ${rule.totalMarks[0]} e ${rule.totalMarks[1]}`);
      break;
    }
    case "ticket": {
      if (entry.kind !== "ticket") return ["Tipo de jogo incompatível com a modalidade"];
      if (!new RegExp(`^\\d{${rule.digits}}$`).test(entry.ticket)) errors.push(`O bilhete tem ${rule.digits} algarismos`);
      break;
    }
    case "matches": {
      if (entry.kind !== "matches") return ["Tipo de jogo incompatível com a modalidade"];
      if (entry.picks.length !== rule.matches) errors.push(`Dê palpite nas ${rule.matches} partidas`);
      entry.picks.forEach((p, i) => {
        if (p.length < 1 || p.length > 3 || new Set(p).size !== p.length || p.some((o) => !["1", "X", "2"].includes(o))) {
          errors.push(`Partida ${i + 1}: escolha coluna 1, empate (X) e/ou coluna 2`);
        }
      });
      break;
    }
  }
  return errors;
}

/* ------------------------------- conferência ------------------------------ */

function segNumbers(segments: SegmentValue[], key: string): number[] {
  const s = segments.find((x) => x.key === key);
  return s && (s.kind === "numbers" || s.kind === "columns") ? s.values : [];
}

/**
 * Confere um jogo contra os segmentos de um resultado. Lança erro se o jogo for inválido:
 * a validação SEMPRE precede a conferência e o salvamento.
 */
export function checkEntry(modality: ModalityId, entry: GameEntry, segments: SegmentValue[]): CheckResult {
  const errors = validateEntry(modality, entry);
  if (errors.length) throw new Error(`Jogo inválido: ${errors.join("; ")}`);
  const { rule } = BET_RULES[modality];
  const wins: TierWin[] = [];
  const matched: CheckResult["matched"] = {};
  const push = (tierId: string, combinations: number) => {
    if (combinations > 0) wins.push({ tierId, label: tierLabel(modality, tierId), combinations });
  };

  if (rule.kind === "pick" && entry.kind === "pick") {
    const n = entry.numbers.length;
    const drawKeys = rule.draws ?? ["dezenas"];
    for (const key of drawKeys) {
      const drawn = new Set(segNumbers(segments, key));
      const hitNums = entry.numbers.filter((x) => drawn.has(x)).sort((a, b) => a - b);
      matched[key] = hitNums;
      const h = hitNums.length;

      if (rule.clovers) {
        const trevosDrawn = new Set(segNumbers(segments, "trevos"));
        const t = entry.clovers ?? [];
        const th = t.filter((x) => trevosDrawn.has(x));
        matched.trevos = th.sort((a, b) => a - b);
        const cloverCombos = [0, 1, 2].map((j) => combosWithHits(t.length, th.length, rule.clovers!.marks[0], j));
        for (const k of rule.hitTiers) {
          const numCombos = combosWithHits(n, h, rule.marks[0], k);
          if (!numCombos) continue;
          if (k >= 4) {
            push(`${k}+2`, numCombos * cloverCombos[2]!);
            push(`${k}+1`, numCombos * (cloverCombos[1]! + cloverCombos[0]!));
          } else {
            push(`${k}+2`, numCombos * cloverCombos[2]!);
            push(`${k}+1`, numCombos * cloverCombos[1]!);
          }
        }
      } else {
        for (const k of rule.hitTiers) push(rule.draws ? `${key}:${k}` : `${k}`, combosWithHits(n, h, rule.marks[0], k));
      }
    }
    if (rule.extra?.kind === "team") {
      const team = segments.find((s) => s.kind === "team");
      if (team && team.kind === "team" && team.value === entry.team) { matched.time = [team.name]; push("time", 1); }
    }
    if (rule.extra?.kind === "month") {
      const month = segments.find((s) => s.kind === "month");
      if (month && month.kind === "month" && month.value === entry.month) { matched.mes = [month.value]; push("mes", 1); }
    }
  }

  if (rule.kind === "columns" && entry.kind === "columns") {
    const drawn = segNumbers(segments, "colunas");
    const positions = entry.columns.map((col, i) => ({ size: col.length, hit: col.includes(drawn[i]!) }));
    matched.colunas = positions.flatMap((p, i) => (p.hit ? [i + 1] : []));
    const dist = positionalDistribution(positions);
    for (const k of rule.hitTiers) push(`${k}`, dist[k] ?? 0);
  }

  if (rule.kind === "ticket" && entry.kind === "ticket") {
    const seg = segments.find((s) => s.kind === "tickets");
    const tickets = seg && seg.kind === "tickets" ? seg.values : [];
    tickets.forEach((t, i) => { if (t === entry.ticket) { matched.bilhetes = [t]; push(`premio${i + 1}`, 1); } });
  }

  if (rule.kind === "matches" && entry.kind === "matches") {
    const seg = segments.find((s) => s.kind === "matches");
    const results = seg && seg.kind === "matches" ? seg.values : [];
    const positions = entry.picks.map((p, i) => ({ size: p.length, hit: !!results[i] && p.includes(results[i]!.outcome) }));
    matched.partidas = positions.flatMap((p, i) => (p.hit ? [i + 1] : []));
    const dist = positionalDistribution(positions);
    for (const k of rule.hitTiers) push(`${k}`, dist[k] ?? 0);
  }

  return { matched, wins };
}
