import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { chatService } from "@/server/context";
import { json } from "@/server/http";
import { chatActor, requireUser } from "@/server/session";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string; aid: string }> }) {
  const u = await requireUser(req);
  if (!u.ok) return u.response;
  const { id, aid } = await params;
  const att = await chatService().attachment(id, aid, await chatActor(u.profile, req));
  if (!att) return u.finish(json({ error: "not_found" }, 404));
  return u.finish(new NextResponse(att.bytes as BodyInit, {
    headers: { "content-type": att.mime, "cache-control": "private, no-store", "content-disposition": "inline", "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'" },
  }));
}
