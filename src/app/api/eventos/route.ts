import type { NextRequest } from "next/server";
import { analytics } from "@/server/context";
import { EVENT_NAMES, SERVER_ONLY, type EventName } from "@/server/analytics/events";
import { authService } from "@/server/auth/service";
import { json, readJson, sameOrigin, sessionToken } from "@/server/http";

const ANON = /^[A-Za-z0-9_-]{8,40}$/;

/** Eventos de produto do cliente. Nomes fechados, sem dados pessoais; eventos sensíveis só o servidor grava. */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);
  const body = await readJson<{ name?: string; anonId?: string; props?: unknown }>(req, 2048);
  const name = body?.name as EventName;
  if (!EVENT_NAMES.includes(name) || SERVER_ONLY.includes(name)) return json({ error: "invalid_event" }, 400);
  const profile = await authService().peek(sessionToken(req));
  const actor = profile ? `u:${profile.id}` : body?.anonId && ANON.test(body.anonId) ? `a:${body.anonId}` : null;
  if (!actor) return json({ error: "invalid_actor" }, 400);
  await analytics().track(name, actor, body?.props, { once: name === "visita" || name === "instalacao_detectada" || name.startsWith("onboarding") });
  if (profile) (await analytics().track("usuario_ativo", actor));
  return new Response(null, { status: 204 });
}
