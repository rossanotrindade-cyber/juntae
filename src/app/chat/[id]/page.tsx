import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { poolStore } from "@/server/context";
import { chatMode } from "@/server/chat/availability";
import { PageHeader } from "@/components/PageHeader";
import { DemoBanner } from "@/components/DemoBadge";
import { StateView } from "@/components/StateView";
import { ChatEntry } from "../ChatEntry";

export const metadata: Metadata = { title: "Atendimento" };
export const dynamic = "force-dynamic";

/** Atendimento do Bolão do Dia. Só para cadastro verificado; nenhuma cota é vendida pelo app. */
export default async function ChatPage({ params }: { params: Promise<{ id: string }> }) {
  const pool = await poolStore().get((await params).id);
  if (!pool) notFound();
  const mode = await chatMode();
  return (
    <div className="page" style={{ maxWidth: 760 }}>
      <PageHeader title="Atendimento" subtitle={pool.title} />
      {mode === "simulado" && <DemoBanner>Atendimento SIMULADO (desenvolvimento): a equipe de teste responde pelo painel. Nenhuma cota é vendida pelo app.</DemoBanner>}
      {mode === "desligado" ? <div className="card"><StateView kind="empty" title="Atendimento indisponível" text="O atendimento está desativado no momento." /></div> : <ChatEntry poolId={pool.id} />}
    </div>
  );
}
