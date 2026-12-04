import type { NextRequest } from "next/server";
import { analytics, subscriptions } from "@/server/context";
import { isEnabled } from "@/domain/feature-flags";
import { appEnv } from "@/server/auth/otp-adapter";
import { json, readJson, sameOrigin } from "@/server/http";
import { requireUser } from "@/server/session";

/**
 * Inicia checkout ligado à conta autenticada. Checkout real (Perfect Pay) só após autorização escrita
 * (flag realCheckout). Fora de produção, devolve a página de pagamento SIMULADA.
 */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);
  const u = await requireUser(req);
  if (!u.ok) return u.response;
  const body = await readJson<{ billing?: string }>(req);
  if (body?.billing !== "monthly" && body?.billing !== "annual") return u.finish(json({ error: "invalid_request" }, 400));
  if (isEnabled("realCheckout")) return u.finish(json({ error: "not_configured", message: "Checkout real ainda não configurado" }, 503));
  if (appEnv() === "production") return u.finish(json({ error: "unavailable", message: "Assinatura indisponível no momento" }, 503));
  const c = await subscriptions().startCheckout(u.profile.id, body.billing);
  await analytics().track("checkout_iniciado", `u:${u.profile.id}`, { billing: body.billing });
  return u.finish(json({ ref: c.ref, product: c.product, url: `/assinatura/checkout-simulado?ref=${c.ref}`, simulated: true }, 201));
}
