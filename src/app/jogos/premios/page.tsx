import type { Metadata } from "next";
import { PageHeader } from "@/components/PageHeader";
import { StateView } from "@/components/StateView";

export const metadata: Metadata = { title: "Histórico de prêmios" };

export default function AwardsPage() {
  return (
    <div className="page">
      <PageHeader title="Histórico de prêmios" subtitle="Premiações identificadas nos seus jogos, com filtros por período, modalidade e concurso. Gratuito." />
      <div className="card">
        <StateView kind="empty" title="Nenhum prêmio identificado" text="Quando a conferência encontrar acertos premiados, eles aparecem aqui." />
      </div>
    </div>
  );
}
