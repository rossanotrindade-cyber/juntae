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
