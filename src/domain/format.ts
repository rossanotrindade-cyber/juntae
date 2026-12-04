/** Formatação pt-BR com fuso America/Sao_Paulo. Datas de concurso são "AAAA-MM-DD" (data civil, sem fuso). */

export const APP_TIMEZONE = "America/Sao_Paulo";

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

export function formatBRL(value: number): string {
  // Intl usa espaço não separável após "R$"; normalizamos para espaço comum para leitura/teste estáveis.
  return brl.format(value).replace(/ /g, " ");
}

/** "2026-12-03" → "03/12/2026" sem conversão de fuso (evita deslocar a data civil). */
export function formatCivilDate(isoDate: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!m) throw new Error(`Data civil inválida: ${isoDate}`);
  return `${m[3]}/${m[2]}/${m[1]}`;
}

const dateTimeFmt = new Intl.DateTimeFormat("pt-BR", {
  timeZone: APP_TIMEZONE,
  day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit",
});

/** Instante ISO (com fuso) → "dd/mm/aaaa, hh:mm" em horário de Brasília. */
export function formatDateTimeBR(isoInstant: string): string {
  return dateTimeFmt.format(new Date(isoInstant));
}

const weekdayFmt = new Intl.DateTimeFormat("pt-BR", { weekday: "long", timeZone: "UTC" });

/** Dia da semana de uma data civil. */
export function weekdayOf(isoDate: string): string {
  return weekdayFmt.format(new Date(`${isoDate}T12:00:00Z`));
}

/** Data civil de hoje em America/Sao_Paulo, formato AAAA-MM-DD. */
export function todayInSaoPaulo(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: APP_TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  return parts;
}
