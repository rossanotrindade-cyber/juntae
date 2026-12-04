import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PLAN_LIMITS } from "@/domain/plans";
import { PageHeader } from "@/components/PageHeader";
import { DemoBanner } from "@/components/DemoBadge";
import { GamesList } from "./GamesList";

export const metadata: Metadata = { title: "Meus jogos" };

export default function GamesPage() {
  return (
    <div className="page">
      <PageHeader title="Meus jogos" subtitle="Cadastre, fotografe e acompanhe a conferência dos seus jogos." />
      <div className="row">
        <Link href="/jogos/novo" className="btn btn--primary">Cadastrar jogo</Link>
        <Link href="/jogos/conferir" className="btn btn--outline">Conferir jogo</Link>
        <Link href="/jogos/scanner" className="btn btn--outline">Ler comprovante</Link>
        <Link href="/jogos/premios" className="btn btn--ghost">Histórico de prêmios</Link>
      </div>
      <DemoBanner>Conferência com resultados fictícios de demonstração.</DemoBanner>
      <Suspense>
        <GamesList freeLimit={PLAN_LIMITS.free.manualGames} />
      </Suspense>
      <p className="small muted">A conferência é indicativa e não comprova posse do bilhete nem direito ao recebimento de prêmio.</p>
    </div>
  );
}
