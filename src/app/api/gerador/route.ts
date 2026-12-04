import type { NextRequest } from "next/server";
import { getModality } from "@/domain/modalities";
import { filteredEntries, fullWheel, MAX_GENERATED, randomEntry, type PickFilters } from "@/domain/generator";
import { json, readJson, sameOrigin } from "@/server/http";
import { optionalPlan } from "@/server/session";

const NOTICE = "Combinações geradas ao acaso ou por filtros escolhidos por você. Nenhum método aumenta a chance de acerto.";

/** Gerador: aleatório simples para todos; filtros e desdobramento exigem Plus (verificado aqui). */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);
  const body = await readJson<{ modality?: string; mode?: string; count?: number; filters?: PickFilters; chosen?: number[] }>(req);
  const modality = body?.modality ? getModality(body.modality) : undefined;
  if (!modality) return json({ error: "invalid_request", message: "Informe a modalidade" }, 400);
  const mode = body?.mode ?? "random";
  if (mode === "random") {
    const count = Number.isInteger(body?.count) ? Math.min(Math.max(body!.count!, 1), MAX_GENERATED) : 1;
    return json({ mode, entries: Array.from({ length: count }, () => randomEntry(modality.id)), notice: NOTICE });
  }
  if (mode !== "filters" && mode !== "wheel") return json({ error: "invalid_request", message: "Modo inválido" }, 400);
  if (await optionalPlan(req) !== "plus") return json({ error: "plus_required", message: "Filtros e desdobramento fazem parte do Plus" }, 403);
  if (mode === "filters") {
    const r = filteredEntries(modality.id, body?.filters ?? {}, Number(body?.count ?? 1));
    return r.ok ? json({ mode, entries: r.entries, notice: NOTICE }) : json({ error: "invalid_filters", message: r.error }, 422);
  }
  const r = fullWheel(modality.id, Array.isArray(body?.chosen) ? body!.chosen! : []);
  return r.ok ? json({ mode, entries: r.wheel.entries, combinations: r.wheel.combinations, coverage: r.wheel.coverage, notice: NOTICE }) : json({ error: "invalid_wheel", message: r.error }, 422);
}
