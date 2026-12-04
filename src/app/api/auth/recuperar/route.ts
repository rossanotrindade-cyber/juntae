import type { NextRequest } from "next/server";
import { authService } from "@/server/auth/service";
import { clientIp, json, readJson, sameOrigin } from "@/server/http";

/**
 * Recuperação de acesso quando o número antigo foi perdido. Passo 1 envia código ao número NOVO;
 * passo 2 confirma o código e abre um pedido para análise da equipe (nunca troca o número sozinho).
 */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);
  const body = await readJson<{ step?: string; oldPhone?: string; newPhone?: string; code?: string; name?: string }>(req);
  const auth = authService();
  if (body?.step === "codigo") {
    const r = await auth.start(String(body.newPhone ?? ""), clientIp(req));
    if (!r.ok) return json({ error: r.code, message: r.message }, r.status);
    return json({ status: "sent", masked: r.masked, ...(r.devCode ? { devCode: r.devCode } : {}) });
  }
  if (body?.step === "enviar") {
    const r = await auth.requestRecovery({ oldPhone: String(body.oldPhone ?? ""), newPhone: String(body.newPhone ?? ""), code: String(body.code ?? ""), name: String(body.name ?? "") });
    if (!r.ok) return json({ error: r.code, message: r.message }, r.status);
    return json({ status: "received", message: "Pedido recebido. Se houver uma conta no número antigo, a equipe vai falar com você pelo número novo." });
  }
  return json({ error: "invalid_step" }, 400);
}
