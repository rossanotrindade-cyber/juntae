import type { NextRequest } from "next/server";
import { chatService } from "@/server/context";
import { convView, msgView } from "@/server/chat/view";
import { json, readJson, sameOrigin } from "@/server/http";
import { chatActor, requireUser } from "@/server/session";

type P = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, { params }: P) {
  const u = requireUser(req);
  if (!u.ok) return u.response;
  const actor = chatActor(u.profile);
  const c = chatService().get((await params).id);
  if (!c || !chatService().canView(c, actor)) return u.finish(json({ error: "not_found" }, 404));
  const forAgent = c.userId !== u.profile.id;
  const messages = chatService().messagesOf(c, actor).map((m) => msgView(m, u.profile.id));
  return u.finish(json({ conversation: convView(c, forAgent), messages, canClaim: actor.agent && c.state === "aguardando", canReply: c.state !== "encerrado" && (c.userId === u.profile.id || c.agentId === u.profile.id) }));
}

export async function POST(req: NextRequest, { params }: P) {
  if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);
  const u = requireUser(req);
  if (!u.ok) return u.response;
  const body = await readJson<{ text?: string }>(req, 8192);
  const r = chatService().post((await params).id, chatActor(u.profile), body?.text);
  if (!r.ok) return u.finish(json({ error: r.code, message: r.message }, r.status));
  return u.finish(json({ message: msgView(r.message, u.profile.id) }, 201));
}
