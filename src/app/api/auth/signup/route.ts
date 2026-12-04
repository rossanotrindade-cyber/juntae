import type { NextRequest } from "next/server";
import { authService, type SignupInput } from "@/server/auth/service";
import { json, readJson, sameOrigin, setSessionCookie } from "@/server/http";
import { analytics } from "@/server/context";
import { maybeBootstrapAdmin } from "@/server/admin/bootstrap";

export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);
  const body = await readJson<Partial<SignupInput>>(req);
  if (!body?.ticket) return json({ error: "invalid_ticket", message: "Verificação expirada. Comece de novo" }, 400);
  const r = await authService().completeSignup(
    {
      ticket: String(body.ticket), name: String(body.name ?? ""), adult: body.adult === true,
      termsVersion: String(body.termsVersion ?? ""), privacyVersion: String(body.privacyVersion ?? ""), marketingOptIn: body.marketingOptIn === true,
    },
    req.headers.get("user-agent") ?? undefined,
  );
  if (!r.ok) return json({ error: r.code, message: r.message }, r.status);
  await analytics().track("cadastro_verificado", `u:${r.profile.id}`, undefined, { once: true });
  await maybeBootstrapAdmin(r.profile);
  const res = json({ status: "signed_in", user: { name: r.profile.name } }, 201);
  setSessionCookie(res, r.token);
  return res;
}
