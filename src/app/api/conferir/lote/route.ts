import type { NextRequest } from "next/server";
import { gameStore } from "@/server/context";
import { json, readJson, sameOrigin } from "@/server/http";
import { optionalPlan } from "@/server/session";
import { authService } from "@/server/auth/service";
import { sessionToken } from "@/server/http";
import { aggregateStatus, checkGame, STATUS_LABEL, validateGame, type Game } from "@/domain/games";
import { PLAN_LIMITS } from "@/domain/plans";
import { MODALITY_IDS, type ModalityId } from "@/domain/modalities";
import { history } from "@/server/results/view";
import type { Contest } from "@/fixtures/contests";

const PLUS_MAX = 500;

/**
 * Conferência de vários jogos. Free/visitante: até 5 jogos enviados pelo aparelho (os jogos Free ficam
 * no aparelho). Plus: até 500 jogos, ou, sem corpo, todos os jogos do backup na nuvem.
 */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);
  const plan = await optionalPlan(req);
  const body = await readJson<{ games?: Game[] }>(req, 512_000);
  let games: Game[];
  if (Array.isArray(body?.games)) {
    games = body.games;
  } else if (plan === "plus") {
    const auth = await authService().authenticate(sessionToken(req));
    games = auth.ok ? (await gameStore().list(auth.profile.id)).map((g) => g.game).filter((g): g is Game => !!g) : [];
  } else {
    return json({ error: "invalid_request", message: "Envie os jogos a conferir" }, 400);
  }
  const max = plan === "plus" ? PLUS_MAX : PLAN_LIMITS.free.manualGames;
  if (games.length > max) return json({ error: plan === "plus" ? "too_many" : "plus_required", message: `Confira até ${max} jogos por vez${plan === "plus" ? "" : " no plano Free"}` }, plan === "plus" ? 413 : 403);
  const lists = new Map<ModalityId, Contest[]>();
  for (const m of new Set(games.map((g) => g?.modality).filter((m): m is ModalityId => (MODALITY_IDS as readonly string[]).includes(String(m))))) lists.set(m, await history(m));
  const results = games.map((g) => {
    const errors = g && typeof g === "object" && lists.has(g.modality) ? validateGame(g) : ["Jogo inválido"];
    if (errors.length) return { id: String(g?.id ?? ""), error: errors[0] };
    const checks = checkGame(g, (n) => lists.get(g.modality)!.find((c) => c.number === n));
    const status = aggregateStatus(checks);
    return { id: g.id, status, statusLabel: STATUS_LABEL[status], contests: checks.map((c) => ({ contest: c.contest, status: c.status })), awards: checks.flatMap((c) => c.awards) };
  });
  return json({ demo: [...lists.values()].some((l) => l[0]?.demo), results });
}
