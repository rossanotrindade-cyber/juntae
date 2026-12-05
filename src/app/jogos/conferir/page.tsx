import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/PageHeader";
import { DemoBanner } from "@/components/DemoBadge";
import { Checker } from "./Checker";
import { contestOptions, modalityNames } from "../contest-options";

export const metadata: Metadata = { title: "Conferir jogo" };

export const revalidate = 300;

export default async function CheckPage() {
  const contests = await contestOptions(false);
  const names = modalityNames();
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
