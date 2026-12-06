import type { NextRequest } from "next/server";
import { randomUUID } from "node:crypto";
import { subscriptions } from "@/server/context";
import { appEnv } from "@/server/auth/otp-adapter";
import { EVENT_TYPES, PRODUCTS, signBody, webhookSecret, type EventType } from "@/server/billing/subscriptions";
import { handleWebhook } from "@/server/billing/webhook";
import { json, readJson, sameOrigin } from "@/server/http";
import { requireUser } from "@/server/session";

/**
 * SIMULADOR DO PROVEDOR (dev). Gera um evento assinado para um checkout do próprio usuário e o entrega
 * pelo mesmo caminho do webhook real. `replay: true` reenvia o último evento (teste de duplicidade).
 */
const last = new Map<string, string>();

export async function POST(req: NextRequest) {
  const secret = webhookSecret();
  if (appEnv() === "production" || !secret) return json({ error: "not_found" }, 404);
  if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);
  const u = await requireUser(req);
  if (!u.ok) return u.response;
  const body = await readJson<{ ref?: string; type?: string; replay?: boolean }>(req);
  if (body?.replay) {
    const raw = last.get(u.profile.id);
    if (!raw) return u.finish(json({ error: "nothing_to_replay" }, 400));
    const r = await handleWebhook(raw, signBody(secret, raw));
    return u.finish(json(r.ok ? { outcome: r.outcome } : { error: r.code }, r.ok ? 200 : r.status));
  }
  const svc = subscriptions();
  const type = body?.type as EventType;
  if (!EVENT_TYPES.includes(type)) return u.finish(json({ error: "invalid_type" }, 400));
  const sub = await svc.forUser(u.profile.id);
  const checkout = body?.ref ? await svc.repo.getCheckout(body.ref) : sub ? await svc.repo.latestCheckout(u.profile.id, sub.product) : undefined;
  if (!checkout || checkout.userId !== u.profile.id) return u.finish(json({ error: "unknown_checkout" }, 404));
  const product = PRODUCTS[checkout.product];
  const raw = JSON.stringify({
    id: `evt_${randomUUID()}`, type, occurredAt: new Date().toISOString(),
    data: { checkoutRef: checkout.ref, subscriptionRef: sub?.ref ?? `sub_${checkout.ref.slice(3)}`, product: checkout.product, amount: product.amount, currency: product.currency },
  });
  last.set(u.profile.id, raw);
  const r = await handleWebhook(raw, signBody(secret, raw));
  return u.finish(json(r.ok ? { outcome: r.outcome, status: r.subscription?.status } : { error: r.code }, r.ok ? 200 : r.status));
}
