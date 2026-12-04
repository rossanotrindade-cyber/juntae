import type { NextRequest } from "next/server";
import { authService } from "@/server/auth/service";
import { maskPhone } from "@/server/auth/phone";
import { auditLog } from "@/server/context";
import { json, readJson, sameOrigin, sessionToken } from "@/server/http";
import { requireUser } from "@/server/session";

/** Conta do titular: dados, consentimento de marketing e aparelhos conectados. */
export async function GET(req: NextRequest) {
  const u = await requireUser(req);
  if (!u.ok) return u.response;
  const auth = authService();
  const p = u.profile;
  const current = await auth.currentFamily(sessionToken(req));
  const devices = (await auth.devices(p.id)).map((d) => ({ ...d, current: d.id === current }));
  return u.finish(json({
    name: p.name, phone: maskPhone(p.phoneE164), plan: p.plan, createdAt: p.createdAt,
    marketing: p.marketingConsent, termsVersion: p.termsVersion, privacyVersion: p.privacyVersion, devices,
  }));
}

type Body = { action?: string; name?: string; granted?: boolean; id?: string };

export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);
  const u = await requireUser(req);
  if (!u.ok) return u.response;
  const body = await readJson<Body>(req);
  const auth = authService();
  const id = u.profile.id;
  const audit = (action: string, details?: Record<string, unknown>) => auditLog().record({ actor: "user:self", action, entity: "profile", entityId: id, details });
  switch (body?.action) {
    case "nome": {
      const r = await auth.updateName(id, String(body.name ?? ""));
      if (!r.ok) return u.finish(json({ error: r.code, message: r.message }, r.status));
      await audit("user.name_changed");
      return u.finish(json({ status: "ok" }));
    }
    case "marketing":
      await auth.setMarketing(id, body.granted === true);
      await audit("user.marketing_changed", { granted: body.granted === true });
      return u.finish(json({ status: "ok", granted: body.granted === true }));
    case "desconectar": {
      const current = await auth.currentFamily(sessionToken(req));
      if (body.id === current) return u.finish(json({ error: "current_device", message: "Para sair deste aparelho, use o botão Sair" }, 400));
      if (!(await auth.revokeDevice(id, String(body.id ?? "")))) return u.finish(json({ error: "not_found", message: "Aparelho não encontrado" }, 404));
      await audit("user.device_revoked");
      return u.finish(json({ status: "ok" }));
    }
    case "desconectar_outros": {
      const current = await auth.currentFamily(sessionToken(req));
      for (const d of await auth.devices(id)) if (d.id !== current) await auth.revokeDevice(id, d.id);
      await audit("user.other_devices_revoked");
      return u.finish(json({ status: "ok" }));
    }
  }
  return u.finish(json({ error: "invalid_action" }, 400));
}
