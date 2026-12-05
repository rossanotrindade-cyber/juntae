import { MODALITIES, type ModalityId, type SegmentSpec } from "./modalities";

export type MatchOutcome = "1" | "X" | "2";

export interface MatchResult {
  home: string;
  away: string;
  outcome: MatchOutcome;
}

/** Valor de um segmento já sorteado. A forma depende do `kind` da especificação. */
export type SegmentValue =
  | { kind: "numbers"; key: string; values: number[] }
  | { kind: "columns"; key: string; values: number[] }
  | { kind: "tickets"; key: string; values: string[] }
  | { kind: "month"; key: string; value: number }
  | { kind: "team"; key: string; value: number; name: string }
  | { kind: "matches"; key: string; values: MatchResult[] };

const isInt = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n);

function validateSegment(spec: SegmentSpec, seg: SegmentValue | undefined): string[] {
  const where = `${spec.label}`;
  if (!seg) return [`${where}: segmento ausente`];
  if (seg.kind !== spec.kind || seg.key !== spec.key) return [`${where}: tipo ou chave divergente`];
  const errors: string[] = [];
  switch (spec.kind) {
    case "numbers": {
      const v = (seg as Extract<SegmentValue, { kind: "numbers" }>).values;
      if (v.length !== spec.count) errors.push(`${where}: esperado ${spec.count} números, recebido ${v.length}`);
      if (v.some((n) => !isInt(n) || n < spec.min || n > spec.max)) errors.push(`${where}: número fora da faixa ${spec.min}–${spec.max}`);
      if (new Set(v).size !== v.length) errors.push(`${where}: números repetidos não são permitidos`);
      break;
    }
    case "columns": {
      const v = (seg as Extract<SegmentValue, { kind: "columns" }>).values;
      if (v.length !== spec.columns) errors.push(`${where}: esperado ${spec.columns} colunas`);
      if (v.some((n) => !isInt(n) || n < spec.min || n > spec.max)) errors.push(`${where}: algarismo fora da faixa ${spec.min}–${spec.max}`);
      break;
    }
    case "tickets": {
      const v = (seg as Extract<SegmentValue, { kind: "tickets" }>).values;
      if (v.length !== spec.count) errors.push(`${where}: esperado ${spec.count} bilhetes`);
      const re = new RegExp(`^\\d{${spec.digits}}$`);
      if (v.some((t) => !re.test(t))) errors.push(`${where}: bilhete deve ter ${spec.digits} algarismos`);
      break;
    }
    case "month": {
      const m = (seg as Extract<SegmentValue, { kind: "month" }>).value;
      if (!isInt(m) || m < 1 || m > 12) errors.push(`${where}: mês inválido`);
      break;
    }
    case "team": {
      const t = seg as Extract<SegmentValue, { kind: "team" }>;
      // 0 = time identificado só pelo nome (a fonte pública não traz o número do time na lista oficial).
      if (!isInt(t.value) || t.value < 0 || t.value > spec.teams) errors.push(`${where}: time fora da lista`);
      if (!t.name.trim()) errors.push(`${where}: nome do time ausente`);
      break;
    }
    case "matches": {
      const v = (seg as Extract<SegmentValue, { kind: "matches" }>).values;
      if (v.length !== spec.count) errors.push(`${where}: esperado ${spec.count} partidas`);
      if (v.some((m) => !["1", "X", "2"].includes(m.outcome))) errors.push(`${where}: resultado de partida inválido`);
      break;
    }
  }
  return errors;
}

/** Valida um resultado contra as regras da modalidade. Lista vazia = válido. */
export function validateDraw(modalityId: ModalityId, segments: SegmentValue[]): string[] {
  const modality = MODALITIES[modalityId];
  const errors = modality.segments.flatMap((spec) =>
    validateSegment(spec, segments.find((s) => s.key === spec.key)),
  );
  if (segments.length !== modality.segments.length) errors.push("Quantidade de segmentos divergente da modalidade");
  return errors;
}

export function padNumber(n: number, pad: number): string {
  return String(n).padStart(pad, "0");
}
