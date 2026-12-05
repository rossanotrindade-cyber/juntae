import type { NextRequest } from "next/server";
import { getModality } from "@/domain/modalities";
import { validateEntry, type GameEntry } from "@/domain/checking";
import { checkGame, aggregateStatus, STATUS_LABEL, type Game } from "@/domain/games";
import { history } from "@/server/results/view";
import { json, readJson, sameOrigin } from "@/server/http";

/**
 * Conferência avulsa (Free, sem cadastro): confere um jogo contra concursos da base pública.
 * Validação no servidor precede a conferência. Resultado indicativo.
 */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);
  const body = await readJson<{ modality?: string; entry?: GameEntry; firstContest?: number; contestsCount?: number }>(req);
  const modality = body?.modality ? getModality(body.modality) : undefined;
  if (!modality || !body?.entry) return json({ error: "invalid_request", message: "Informe modalidade e jogo" }, 400);
  const errors = validateEntry(modality.id, body.entry);
  if (errors.length) return json({ error: "invalid_entry", errors }, 422);
  const list = await history(modality.id);
  const latest = list[0]!.number;
  const demo = list[0]!.demo;
  const game: Game = {
    id: "avulso", modality: modality.id, entry: body.entry,
    firstContest: Number.isInteger(body.firstContest) ? body.firstContest! : latest,
    contestsCount: Number.isInteger(body.contestsCount) ? Math.min(Math.max(body.contestsCount!, 1), 12) : 1,
  };
  const checks = checkGame(game, (n) => list.find((c) => c.number === n));
  return json({
    demo,
    status: aggregateStatus(checks),
    statusLabel: STATUS_LABEL[aggregateStatus(checks)],
    checks: checks.map((c) => ({ contest: c.contest, status: c.status, statusLabel: STATUS_LABEL[c.status], matched: c.result?.matched ?? null, awards: c.awards })),
    notice: demo ? "Resultado indicativo com dados fictícios. Não comprova posse do bilhete nem direito a prêmio." : "Resultado indicativo com base nos resultados públicos da Caixa. Não comprova posse do bilhete nem direito a prêmio: confira sempre na fonte oficial.",
  });
}
