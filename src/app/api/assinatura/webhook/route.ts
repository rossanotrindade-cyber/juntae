import type { NextRequest } from "next/server";
import { json } from "@/server/http";
import { handleWebhook } from "@/server/billing/webhook";

/** Webhook do provedor de assinatura (contrato mock assinado por HMAC). Sem sessão: autenticado pela assinatura. */
export async function POST(req: NextRequest) {
  const raw = await req.text();
  if (raw.length > 32_768) return json({ error: "too_large" }, 413);
  const r = await handleWebhook(raw, req.headers.get("x-juntae-signature"));
  return r.ok ? json({ received: true, outcome: r.outcome }) : json({ error: r.code }, r.status);
}
