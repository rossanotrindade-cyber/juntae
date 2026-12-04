import type { NextRequest } from "next/server";
import { deleteAccount } from "@/server/account";
import { clearSessionCookie, json, readJson, sameOrigin } from "@/server/http";
import { requireUser } from "@/server/session";

/** Exclusão da conta pelo titular (LGPD). Exige digitar a confirmação. */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);
  const u = await requireUser(req);
  if (!u.ok) return u.response;
  const body = await readJson<{ confirmacao?: string }>(req);
  const r = await deleteAccount(u.profile, String(body?.confirmacao ?? ""));
  if (!r.ok) return u.finish(json({ error: r.code, message: r.message }, r.status));
  const res = json({ status: "deleted" });
  clearSessionCookie(res);
  return res;
}
