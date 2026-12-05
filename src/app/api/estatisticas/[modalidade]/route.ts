import type { NextRequest } from "next/server";
import { getModality } from "@/domain/modalities";
import { history } from "@/server/results/view";
import { json } from "@/server/http";
import { optionalPlan } from "@/server/session";
import { statsReport } from "@/server/stats/report";

/** Estatísticas descritivas. A janela Free (20 concursos) é aplicada aqui, não só na interface. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ modalidade: string }> }) {
  const modality = getModality((await params).modalidade);
  if (!modality) return json({ error: "not_found" }, 404);
  const requested = Number(req.nextUrl.searchParams.get("janela") ?? 0) || undefined;
  return json(statsReport(modality.id, await history(modality.id), await optionalPlan(req), requested));
}
