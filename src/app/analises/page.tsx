import type { Metadata } from "next";
import { Suspense } from "react";
import { MODALITY_LIST } from "@/domain/modalities";
import { PageHeader } from "@/components/PageHeader";
import { DemoBanner } from "@/components/DemoBadge";
import { StatsExplorer } from "./StatsExplorer";

export const metadata: Metadata = { title: "Análises" };

export default function AnalyticsPage() {
  const modalities = MODALITY_LIST.filter((m) => m.segments.some((s) => s.kind === "numbers")).map((m) => ({ id: m.id, name: m.name }));
  return (
    <div className="page">
      <PageHeader title="Análises" subtitle="Estatísticas descritivas do histórico. Ajudam a conhecer o passado; não preveem sorteios." />
      <DemoBanner />
      <Suspense>
        <StatsExplorer modalities={modalities} />
      </Suspense>
    </div>
  );
}
