import type { NextRequest } from "next/server";
import { analytics, chatService, poolStore, settingsStore } from "@/server/context";
import { chatMode, hoursNow } from "@/server/chat/availability";
import { convView } from "@/server/chat/view";
import { json, readJson, sameOrigin } from "@/server/http";
import { requireUser } from "@/server/session";

/** Minhas conversas. */
export async function GET(req: NextRequest) {
  const u = requireUser(req);
  if (!u.ok) return u.response;
  return u.finish(json({ mode: chatMode(), hours: hoursNow(), conversations: chatService().listForUser(u.profile.id).map((c) => convView(c, false)) }));
}

/** Abre (ou retoma) a conversa do usuário sobre um bolão. Exige cadastro verificado. */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);
  const u = requireUser(req);
  if (!u.ok) return u.response;
  if (chatMode() === "desligado") return u.finish(json({ error: "chat_disabled", message: "Atendimento indisponível no momento" }, 503));
  const body = await readJson<{ poolId?: string }>(req);
  const pool = body?.poolId ? poolStore().get(body.poolId) : undefined;
  if (!pool) return u.finish(json({ error: "not_found", message: "Bolão não encontrado" }, 404));
  const { settings } = settingsStore();
  const hours = hoursNow();
  const before = chatService().listForUser(u.profile.id).length;
  const c = chatService().open({ id: u.profile.id, name: u.profile.name }, pool.id, settings.texts.supportGreeting,
    hours.open ? null : `${settings.texts.outOfHours}${hours.next ? ` Próximo horário de atendimento: ${hours.next}.` : ""}`);
  if (chatService().listForUser(u.profile.id).length > before) analytics().track("chat_aberto", `u:${u.profile.id}`);
  return u.finish(json({ conversation: convView(c, false) }, 201));
}
