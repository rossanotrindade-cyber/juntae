import type { NextRequest } from "next/server";
import { MODULE_PERMISSION } from "@/server/admin/staff";
import { allowedModules, moduleAction, moduleData } from "@/server/admin/modules";
import { json, readJson, sameOrigin } from "@/server/http";
import { requireStaff } from "@/server/session";

/**
 * São Paulo: a fonte pública da Caixa recusa (HTTP 403) chamadas de servidores fora do Brasil,
 * e "Buscar resultados agora" roda por esta rota.
 */
export const preferredRegion = "gru1";
export const maxDuration = 60;

type P = { params: Promise<{ modulo: string }> };

export async function GET(req: NextRequest, { params }: P) {
  const mod = (await params).modulo;
  const perm = MODULE_PERMISSION[mod];
  if (!perm) return json({ error: "not_found" }, 404);
  const s = await requireStaff(req, perm);
  if (!s.ok) return s.response;
  const r = await moduleData(mod, { userId: s.profile.id, role: s.role }, req.nextUrl.searchParams);
  return s.finish(json({ ...(r.body as object), role: s.role, modules: allowedModules(s.role) }, r.status));
}

export async function POST(req: NextRequest, { params }: P) {
  if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);
  const mod = (await params).modulo;
  const perm = MODULE_PERMISSION[mod];
  if (!perm) return json({ error: "not_found" }, 404);
  const s = await requireStaff(req, perm);
  if (!s.ok) return s.response;
  const body = (await readJson<Record<string, unknown>>(req, 16_384)) ?? {};
  const r = await moduleAction(mod, { userId: s.profile.id, role: s.role }, body);
  return s.finish(json(r.body, r.status));
}
