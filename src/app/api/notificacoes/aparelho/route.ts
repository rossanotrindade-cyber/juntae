import type { NextRequest } from "next/server";
import { notifications } from "@/server/context";
import { json, readJson, sameOrigin } from "@/server/http";
import { requireUser } from "@/server/session";
import { pushConfig, validateSubscription } from "@/server/push/webpush";

/** Inscreve ou remove ESTE aparelho para receber avisos (Web Push). */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);
  const u = await requireUser(req);
  if (!u.ok) return u.response;
  const body = await readJson<{ action?: string; subscription?: unknown; endpoint?: string }>(req, 4_096);
  const svc = notifications();
  if (body?.action === "inscrever") {
    if (!pushConfig()) return u.finish(json({ error: "push_unavailable", message: "Avisos no aparelho ainda não estão disponíveis" }, 409));
    const sub = validateSubscription(body.subscription);
    if (!sub) return u.finish(json({ error: "invalid_subscription", message: "Inscrição do navegador inválida" }, 400));
    if ((await svc.subscriptionsOf(u.profile.id)).length >= 10 && !(await svc.subscriptionsOf(u.profile.id)).some((s) => s.endpoint === sub.endpoint)) {
      return u.finish(json({ error: "too_many_devices", message: "Limite de 10 aparelhos com avisos" }, 409));
    }
    await svc.saveSubscription(u.profile.id, sub);
    return u.finish(json({ status: "subscribed" }));
  }
  if (body?.action === "remover" && typeof body.endpoint === "string") {
    await svc.removeSubscription(u.profile.id, body.endpoint);
    return u.finish(json({ status: "removed" }));
  }
  return u.finish(json({ error: "invalid_action" }, 400));
}
