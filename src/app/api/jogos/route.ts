import type { NextRequest } from "next/server";
import type { Game } from "@/domain/games";
import { gameStore } from "@/server/context";
import { json, readJson, sameOrigin } from "@/server/http";
import { requireUser } from "@/server/session";

export async function GET(req: NextRequest) {
  const u = await requireUser(req);
  if (!u.ok) return u.response;
  const games = (await gameStore().list(u.profile.id)).map(({ userId: _u, ...g }) => g);
  return u.finish(json({ plan: u.profile.plan, games }));
}

export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);
  const u = await requireUser(req);
  if (!u.ok) return u.response;
  const body = await readJson<{ game?: Game }>(req, 16_384);
  if (!body?.game) return json({ error: "invalid_request" }, 400);
  const r = await gameStore().save(u.profile.id, u.profile.plan, body.game);
  if (!r.ok) {
    const status = r.code === "limit_reached" ? 409 : r.code === "conflict" ? 409 : 422;
    const message = r.code === "limit_reached"
      ? `Você atingiu o limite de ${r.limit} jogos do plano Free. Exclua um jogo ou conheça o Plus.`
      : r.code === "conflict" ? "Identificador em uso" : "Jogo inválido";
    return u.finish(json({ error: r.code, message, errors: r.errors, count: r.count, limit: r.limit }, status));
  }
  return u.finish(json({ status: "saved", id: r.stored.id, count: r.count, limit: Number.isFinite(r.limit) ? r.limit : null, cloud: !!r.stored.game }, 201));
}
