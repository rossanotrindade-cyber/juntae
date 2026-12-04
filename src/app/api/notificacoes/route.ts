import type { NextRequest } from "next/server";
import { notifications, settingsStore } from "@/server/context";
import { MODALITY_IDS, type ModalityId } from "@/domain/modalities";
import { json, readJson, sameOrigin } from "@/server/http";
import { requireUser } from "@/server/session";

/** Preferências de notificação de resultados (opt-in) e caixa de entrada simulada. */
export async function GET(req: NextRequest) {
  const u = requireUser(req);
  if (!u.ok) return u.response;
  const svc = notifications();
  return u.finish(json({ prefs: svc.getPrefs(u.profile.id), outbox: svc.outbox(u.profile.id), delivery: "simulada", available: settingsStore().settings.adjustable.resultNotifications }));
}

export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);
  const u = requireUser(req);
  if (!u.ok) return u.response;
  const body = await readJson<{ enabled?: boolean; modalities?: string[] }>(req);
  const mods = (Array.isArray(body?.modalities) ? body.modalities : []).filter((m): m is ModalityId => (MODALITY_IDS as readonly string[]).includes(m));
  return u.finish(json({ prefs: notifications().setPrefs(u.profile.id, { enabled: body?.enabled === true, modalities: mods }) }));
}
