import type { Metadata } from "next";
import { Suspense } from "react";
import { PLAN_LIMITS } from "@/domain/plans";
import { PageHeader } from "@/components/PageHeader";
import { DemoBanner } from "@/components/DemoBadge";
import { Checker } from "../conferir/Checker";
import { contestOptions, modalityNames } from "../contest-options";

export const metadata: Metadata = { title: "Cadastrar jogo" };

export const revalidate = 300;

export default async function NewGamePage() {
  return (
    <div className="page" style={{ maxWidth: 760 }}>
      <PageHeader title="Cadastrar jogo" subtitle="Escolha a modalidade, marque os números e informe os concursos (inclusive Teimosinha)." />
      <DemoBanner>Concursos e resultados fictícios de demonstração. Salvar exige conta verificada.</DemoBanner>
      <p className="small muted" style={{ margin: 0 }}>
        Plano Free: até {PLAN_LIMITS.free.manualGames} jogos, guardados neste aparelho. Plano Plus: jogos ilimitados com backup na nuvem.
      </p>
      <Suspense>
        <Checker contests={await contestOptions(true)} names={modalityNames()} mode="save" />
      </Suspense>
    </div>
  );
}
