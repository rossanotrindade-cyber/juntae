import type { NextRequest } from "next/server";
import { gameStore } from "@/server/context";
import { json, readJson, sameOrigin } from "@/server/http";
import { requireUser } from "@/server/session";
import { validateGame, type Game } from "@/domain/games";

/** Importação de jogos (Plus): valida cada jogo, ignora duplicados e informa o que foi recusado. */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);
  const u = await requireUser(req);
  if (!u.ok) return u.response;
  if (u.profile.plan !== "plus") return u.finish(json({ error: "plus_required", message: "Importação de jogos faz parte do Plus" }, 403));
  const body = await readJson<{ games?: Game[] }>(req, 256_000);
  if (!Array.isArray(body?.games) || body.games.length > 500) return u.finish(json({ error: "invalid_request", message: "Envie até 500 jogos" }, 400));
  const store = gameStore();
  const existing = new Set((await store.list(u.profile.id)).map((g) => (g.game ? JSON.stringify([g.game.modality, g.game.entry, g.game.firstContest]) : "")));
  const result = { imported: 0, duplicates: 0, rejected: [] as { index: number; errors: string[] }[] };
  for (const [index, g] of body.games.entries()) {
    const errors = validateGame(g);
    if (errors.length) { result.rejected.push({ index, errors }); continue; }
    const key = JSON.stringify([g.modality, g.entry, g.firstContest]);
    if (existing.has(key)) { result.duplicates++; continue; }
    const r = await store.save(u.profile.id, u.profile.plan, g);
    if (r.ok) { result.imported++; existing.add(key); } else result.rejected.push({ index, errors: r.errors ?? [r.code] });
  }
  return u.finish(json(result));
}
