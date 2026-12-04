import type { NextRequest } from "next/server";
import { analytics, auditLog, chatService, staffDirectory } from "@/server/context";
import { can } from "@/server/admin/staff";
import { json, readJson, sameOrigin } from "@/server/http";
import { chatActor, requireUser } from "@/server/session";

/** Assumir (atômico), transferir (com trilha) e encerrar. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);
  const u = requireUser(req);
  if (!u.ok) return u.response;
  const id = (await params).id;
  const actor = chatActor(u.profile);
  const body = await readJson<{ action?: string; toAgentId?: string }>(req);
  const chat = chatService();
  const c = chat.get(id);
  if (body?.action === "claim") {
    const r = chat.claim(id, actor);
    if (!r.ok) return u.finish(json({ error: r.code, message: r.message }, r.status));
    analytics().track("chat_assumido", `u:${r.conversation.userId}`);
    return u.finish(json({ status: "claimed" }));
  }
  if (body?.action === "transfer") {
    const to = String(body.toAgentId ?? "");
    const r = chat.transfer(id, actor, to, can(staffDirectory().roleOf(to), "support.queue"));
    if (!r.ok) return u.finish(json({ error: r.code, message: r.message }, r.status));
    auditLog().record({ actor: `user:${u.profile.id}`, action: "chat.transferred", entity: "conversation", entityId: id, details: { to } });
    return u.finish(json({ status: "transferred" }));
  }
  if (body?.action === "close") {
    const r = chat.close(id, actor);
    if (!r.ok) return u.finish(json({ error: r.code, message: r.message }, r.status));
    if (c) analytics().track("chat_encerrado", `u:${c.userId}`);
    return u.finish(json({ status: "closed" }));
  }
  return u.finish(json({ error: "invalid_request" }, 400));
}
