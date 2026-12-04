import type { NextRequest } from "next/server";
import { subscriptions } from "@/server/context";
import { SUB_STATUS_LABEL } from "@/server/billing/subscriptions";
import { isEnabled } from "@/domain/feature-flags";
import { appEnv } from "@/server/auth/otp-adapter";
import { json } from "@/server/http";
import { requireUser } from "@/server/session";

/** Status da assinatura conforme o servidor (o retorno do checkout nunca ativa nada). */
export async function GET(req: NextRequest) {
  const u = await requireUser(req);
  if (!u.ok) return u.response;
  const s = await subscriptions().forUser(u.profile.id);
  return u.finish(json({
    plan: u.profile.plan,
    checkoutMode: isEnabled("realCheckout") ? "real" : appEnv() === "production" ? "indisponivel" : "simulado",
    subscription: s && { ref: s.ref, product: s.product, status: s.status, statusLabel: SUB_STATUS_LABEL[s.status], periodEnd: s.periodEnd, needsReview: s.needsReview },
  }));
}
