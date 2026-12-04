import type { NextRequest } from "next/server";
import { gameStore } from "@/server/context";
import { json, sameOrigin } from "@/server/http";
import { requireUser } from "@/server/session";

/** Excluir é sempre permitido, inclusive após downgrade. */
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);
  const u = requireUser(req);
  if (!u.ok) return u.response;
  const ok = gameStore().remove(u.profile.id, (await params).id);
  return u.finish(json(ok ? { status: "deleted" } : { error: "not_found" }, ok ? 200 : 404));
}
