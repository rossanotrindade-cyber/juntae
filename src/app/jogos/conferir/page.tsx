import type { Metadata } from "next";
import { Suspense } from "react";
import { MODALITY_IDS, MODALITIES } from "@/domain/modalities";
import { CONTESTS } from "@/fixtures/contests";
import { formatCivilDate } from "@/domain/format";
import { PageHeader } from "@/components/PageHeader";
import { DemoBanner } from "@/components/DemoBadge";
import { Checker, type ContestOption } from "./Checker";

export const metadata: Metadata = { title: "Conferir jogo" };

export default function CheckPage() {
  const contests = Object.fromEntries(
    MODALITY_IDS.map((id) => [id, [...CONTESTS[id]].reverse().map((c): ContestOption => ({ number: c.number, label: `${c.number} · ${formatCivilDate(c.date)}` }))]),
  ) as Record<string, ContestOption[]>;
  const names = Object.fromEntries(MODALITY_IDS.map((id) => [id, MODALITIES[id].name]));
  return (
    <div className="page" style={{ maxWidth: 760 }}>
      <PageHeader title="Conferir jogo" subtitle="Grátis e sem cadastro. Informe seu jogo e o concurso; para Teimosinha, escolha quantos concursos seguidos." />
      <DemoBanner>Conferência com resultados fictícios de demonstração. O resultado é indicativo e não comprova posse do bilhete nem direito a prêmio.</DemoBanner>
      <Suspense>
        <Checker contests={contests} names={names} />
      </Suspense>
    </div>
  );
}
