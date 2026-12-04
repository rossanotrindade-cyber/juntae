import type { NextRequest } from "next/server";
import { authService } from "@/server/auth/service";
import { clientIp, json, readJson, sameOrigin } from "@/server/http";

export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);
  const body = await readJson<{ phone?: string }>(req);
  if (!body?.phone) return json({ error: "invalid_phone", message: "Informe seu WhatsApp" }, 400);
  const r = await authService().start(body.phone, clientIp(req));
  if (!r.ok) return json({ error: r.code, message: r.message }, r.status);
  return json({ status: "sent", masked: r.masked, ...(r.devCode ? { devCode: r.devCode, devNotice: "Código de desenvolvimento (provedor simulado). Nunca aparece em produção." } : {}) });
}
