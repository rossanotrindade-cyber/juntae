import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { getModality } from "@/domain/modalities";
import { fixtureResultsSource } from "@/adapters/results-fixture";

/** Dados públicos de resultados (leitura livre). Fonte da Fase B: fixtures fictícias. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ modalidade: string }> }) {
  const modality = getModality((await params).modalidade);
  if (!modality) return NextResponse.json({ error: "not_found" }, { status: 404 });
  const limitParam = Number(req.nextUrl.searchParams.get("limite") ?? 30);
  const limit = Number.isInteger(limitParam) && limitParam > 0 ? Math.min(limitParam, 100) : 30;
  const history = await fixtureResultsSource.history(modality.id, { limit });
  return NextResponse.json(
    { modality: modality.id, source: fixtureResultsSource.kind, demo: true, contests: history },
    { headers: { "cache-control": "public, max-age=60, s-maxage=300, stale-while-revalidate=600" } },
  );
}
