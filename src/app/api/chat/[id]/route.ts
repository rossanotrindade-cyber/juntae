import type { NextRequest } from "next/server";
import { chatService } from "@/server/context";
import { canReadContent } from "@/server/chat/service";
import { convView, msgView } from "@/server/chat/view";
import { json, readJson, sameOrigin } from "@/server/http";
import { chatActor, requireUser } from "@/server/session";

type P = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, { params }: P) {
  const u = await requireUser(req);
  if (!u.ok) return u.response;
  const actor = await chatActor(u.profile, req);
  const c = await chatService().get((await params).id);
  if (!c || !chatService().canView(c, actor)) return u.finish(json({ error: "not_found" }, 404));
  const forAgent = c.userId !== u.profile.id;
  const messages = (await chatService().messagesOf(c, actor)).map((m) => msgView(m, u.profile.id));
  return u.finish(json({ conversation: await convView(c, forAgent), messages, contentHidden: !canReadContent(c, actor), canClaim: actor.agent && c.state === "aguardando", canReply: c.state !== "encerrado" && (c.userId === u.profile.id || c.agentId === u.profile.id) }));
}

export async function POST(req: NextRequest, { params }: P) {
  if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);
  const u = await requireUser(req);
  if (!u.ok) return u.response;
  const body = await readJson<{ text?: string }>(req, 8192);
  const r = await chatService().post((await params).id, await chatActor(u.profile, req), body?.text);
  if (!r.ok) return u.finish(json({ error: r.code, message: r.message }, r.status));
  return u.finish(json({ message: msgView(r.message, u.profile.id) }, 201));
}
