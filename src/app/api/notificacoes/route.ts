import type { NextRequest } from "next/server";
import { notifications, settingsStore } from "@/server/context";
import { MODALITY_IDS, type ModalityId } from "@/domain/modalities";
import { json, readJson, sameOrigin } from "@/server/http";
import { requireUser } from "@/server/session";
import { pushConfig } from "@/server/push/webpush";

/** Preferências de notificação de resultados (opt-in), caixa de entrada e chave pública de push. */
export async function GET(req: NextRequest) {
  const u = await requireUser(req);
  if (!u.ok) return u.response;
  const svc = notifications();
  const cfg = pushConfig();
  return u.finish(json({
    prefs: await svc.getPrefs(u.profile.id), outbox: await svc.outbox(u.profile.id),
    delivery: cfg ? "webpush" : "simulada", pushPublicKey: cfg?.publicKey ?? null,
    devices: (await svc.subscriptionsOf(u.profile.id)).length,
    available: (await settingsStore().get()).adjustable.resultNotifications,
  }));
}

export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);
  const u = await requireUser(req);
  if (!u.ok) return u.response;
  const body = await readJson<{ enabled?: boolean; modalities?: string[] }>(req);
  const mods = (Array.isArray(body?.modalities) ? body.modalities : []).filter((m): m is ModalityId => (MODALITY_IDS as readonly string[]).includes(m));
  return u.finish(json({ prefs: (await notifications().setPrefs(u.profile.id, { enabled: body?.enabled === true, modalities: mods })) }));
}
