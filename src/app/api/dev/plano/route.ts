import type { NextRequest } from "next/server";
import { authService } from "@/server/auth/service";
import { appEnv } from "@/server/auth/otp-adapter";
import { usingDatabase } from "@/server/context";
import { json, readJson, sameOrigin } from "@/server/http";
import { requireUser } from "@/server/session";

/**
 * FERRAMENTA DE DESENVOLVIMENTO: alterna Free/Plus sem pagamento para testar limites.
 * Inexistente em produção (404). Na Fase D o plano passa a vir só do webhook verificado do pagamento.
 */
export async function POST(req: NextRequest) {
  // VULN-02: qualquer site com banco (publicado) também recusa; só dev local em memória alterna o plano.
  if (appEnv() === "production" || usingDatabase()) return json({ error: "not_found" }, 404);
  if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);
  const u = await requireUser(req);
  if (!u.ok) return u.response;
  const body = await readJson<{ plan?: string }>(req);
  if (body?.plan !== "free" && body?.plan !== "plus") return u.finish(json({ error: "invalid_request" }, 400));
  await authService().setPlan(u.profile.id, body.plan);
  return u.finish(json({ plan: body.plan, dev: true }));
}
