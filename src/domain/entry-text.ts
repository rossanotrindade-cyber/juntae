import type { GameEntry } from "./checking";
import { MONTHS_PT } from "./modalities";

/** Representação textual curta de um jogo (listas, exportação TXT/PDF). */
export function entryToText(e: GameEntry): string {
  switch (e.kind) {
    case "pick": return [e.numbers.map((n) => String(n).padStart(2, "0")).join(" "), e.clovers ? `trevos ${e.clovers.join(" ")}` : "", e.team ? `time ${e.team}` : "", e.month ? `mês ${MONTHS_PT[e.month - 1] ?? e.month}` : ""].filter(Boolean).join(" | ");
    case "columns": return e.columns.map((c) => c.join("/")).join(" ");
    case "ticket": return `bilhete ${e.ticket}`;
    case "matches": return e.picks.map((p) => p.join("")).join(" ");
  }
}

