import type { NextRequest } from "next/server";
import { chatService } from "@/server/context";
import { MAX_ATTACHMENT_BYTES } from "@/server/chat/service";
import { msgView } from "@/server/chat/view";
import { json, sameOrigin } from "@/server/http";
import { chatActor, requireUser } from "@/server/session";

/** Anexo privado (imagem). Tipo real pelos bytes; tamanho limitado; visível só aos participantes. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);
  const u = await requireUser(req);
  if (!u.ok) return u.response;
  if (Number(req.headers.get("content-length") ?? 0) > MAX_ATTACHMENT_BYTES + 64 * 1024) return u.finish(json({ error: "too_large", message: "Imagem acima de 5 MB" }, 413));
  let file: File | null = null;
  try { const f = (await req.formData()).get("arquivo"); file = f instanceof File ? f : null; } catch { /* inválido */ }
  if (!file) return u.finish(json({ error: "invalid_request", message: "Envie a imagem no campo 'arquivo'" }, 400));
  const r = await chatService().attach((await params).id, await chatActor(u.profile, req), new Uint8Array(await file.arrayBuffer()));
  if (!r.ok) return u.finish(json({ error: r.code, message: r.message }, r.status));
  return u.finish(json({ message: msgView(r.message, u.profile.id) }, 201));
}
