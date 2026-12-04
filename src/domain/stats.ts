import type { Contest } from "@/fixtures/contests";

export interface FrequencyRow {
  value: number;
  /** Ocorrências absolutas na janela. */
  count: number;
  /** count / número de concursos na janela (denominador explícito). */
  share: number;
  /** Concursos desde a última ocorrência (0 = saiu no último). null = não saiu na janela. */
  delay: number | null;
}

/**
 * Frequência e atraso descritivos de um segmento numérico numa janela de concursos.
 * `contests` deve vir do mais recente para o mais antigo. Estatística do passado: não prevê resultados.
 */
export function frequencyTable(contests: Contest[], segmentKey: string, min: number, max: number): { rows: FrequencyRow[]; window: number } {
  const window = contests.length;
  const rows: FrequencyRow[] = [];
  for (let v = min; v <= max; v++) {
    let count = 0;
    let delay: number | null = null;
    contests.forEach((c, idx) => {
      const seg = c.segments.find((s) => s.key === segmentKey);
      if (seg && seg.kind === "numbers" && seg.values.includes(v)) {
        count++;
        if (delay === null) delay = idx;
      }
    });
    rows.push({ value: v, count, share: window ? count / window : 0, delay });
  }
  return { rows, window };
}

export function parityOf(values: number[]): { even: number; odd: number } {
  const even = values.filter((v) => v % 2 === 0).length;
  return { even, odd: values.length - even };
}

/** Distribuição de pares por concurso: quantos concursos tiveram 0, 1, 2… números pares. */
export function parityDistribution(contests: Contest[], segmentKey: string): { evens: number; contests: number }[] {
  const counts = new Map<number, number>();
  for (const c of contests) {
    const seg = c.segments.find((s) => s.key === segmentKey);
    if (!seg || seg.kind !== "numbers") continue;
    const e = parityOf(seg.values).even;
    counts.set(e, (counts.get(e) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => a[0] - b[0]).map(([evens, n]) => ({ evens, contests: n }));
}

/** Repetidas: quantos números de cada concurso também saíram no concurso anterior. contests: mais recente primeiro. */
export function repeatsBetweenContests(contests: Contest[], segmentKey: string): { contest: number; repeated: number[] }[] {
  const out: { contest: number; repeated: number[] }[] = [];
  for (let i = 0; i < contests.length - 1; i++) {
    const cur = contests[i]!.segments.find((s) => s.key === segmentKey);
    const prev = contests[i + 1]!.segments.find((s) => s.key === segmentKey);
    if (cur?.kind !== "numbers" || prev?.kind !== "numbers") continue;
    out.push({ contest: contests[i]!.number, repeated: cur.values.filter((v) => prev.values.includes(v)) });
  }
  return out;
}

/** Pares de números que mais saíram juntos na janela. */
export function topPairs(contests: Contest[], segmentKey: string, limit = 10): { pair: [number, number]; count: number }[] {
  const counts = new Map<string, number>();
  for (const c of contests) {
    const seg = c.segments.find((s) => s.key === segmentKey);
    if (seg?.kind !== "numbers") continue;
    const v = seg.values;
    for (let i = 0; i < v.length; i++) for (let j = i + 1; j < v.length; j++) {
      const k = v[i]! < v[j]! ? `${v[i]}-${v[j]}` : `${v[j]}-${v[i]}`;
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([k, count]) => ({ pair: k.split("-").map(Number) as [number, number], count }));
}

/**
 * Ciclos: um ciclo termina quando todos os números da faixa já saíram ao menos uma vez desde o início
 * do ciclo. Contado do mais antigo para o mais recente. Definição documentada em docs/estatisticas.md.
 */
export function cycles(contestsNewestFirst: Contest[], segmentKey: string, min: number, max: number): { completed: { from: number; to: number; length: number }[]; current: { from: number | null; missing: number[] } } {
  const chrono = [...contestsNewestFirst].reverse();
  const universe = max - min + 1;
  const completed: { from: number; to: number; length: number }[] = [];
  let seen = new Set<number>();
  let from: number | null = null;
  let len = 0;
  for (const c of chrono) {
    const seg = c.segments.find((s) => s.key === segmentKey);
    if (seg?.kind !== "numbers") continue;
    from ??= c.number;
    len++;
    seg.values.forEach((v) => seen.add(v));
    if (seen.size === universe) {
      completed.push({ from, to: c.number, length: len });
      seen = new Set();
      from = null;
      len = 0;
    }
  }
  const missing: number[] = [];
  for (let v = min; v <= max; v++) if (!seen.has(v)) missing.push(v);
  return { completed, current: { from, missing } };
}
