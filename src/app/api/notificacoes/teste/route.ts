import type { NextRequest } from "next/server";
import { authService } from "@/server/auth/service";
import { notifications } from "@/server/context";
import { json, sameOrigin } from "@/server/http";
import { requireUser } from "@/server/session";
import { deliver, pushSender } from "@/server/push/webpush";

/** Aviso de teste para os aparelhos do próprio usuário (homologação em iPhone e Android). 1 por minuto. */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);
  const u = await requireUser(req);
  if (!u.ok) return u.response;
  const sender = pushSender();
  if (!sender) return u.finish(json({ error: "push_unavailable", message: "Avisos no aparelho ainda não estão disponíveis" }, 409));
  const repo = authService().repo;
  const key = `push-test:${u.profile.id}`;
  if ((await repo.countSends(key, Date.now() - 60_000)) > 0) return u.finish(json({ error: "rate_limited", message: "Aguarde um minuto para outro teste" }, 429));
  await repo.addSend(key, Date.now());
  const r = await deliver(notifications(), sender, [{ userId: u.profile.id, key: `teste-${Date.now()}`, title: "Teste do Juntaê", body: "Os avisos de resultado estão funcionando neste aparelho.", url: "/perfil" }]);
  return u.finish(json({ status: "ok", ...r }));
}
