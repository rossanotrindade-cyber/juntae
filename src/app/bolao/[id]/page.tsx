import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { poolStore } from "@/server/context";
import { chatMode } from "@/server/chat/availability";
import { MODALITIES } from "@/domain/modalities";
import { formatCivilDate } from "@/domain/format";
import { PageHeader } from "@/components/PageHeader";
import { DemoBanner } from "@/components/DemoBadge";
import { AvailabilityBadge } from "../AvailabilityBadge";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Detalhe do bolão" };

export default async function PoolDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const pool = await poolStore().get((await params).id);
  if (!pool) notFound();
  const mode = await chatMode();
  return (
    <div className="page">
      <PageHeader title={pool.title} subtitle={`${MODALITIES[pool.modality].name} · concurso ${pool.contestNumber} · sorteio em ${formatCivilDate(pool.drawDate)}`} />
      <DemoBanner />
      <div className="card stack">
        <div><AvailabilityBadge value={pool.availability} /></div>
        <p style={{ margin: 0 }}>{pool.description}</p>
        <p className="small muted" style={{ margin: 0 }}>A disponibilidade é indicativa e não reserva participação. Condições são explicadas pelo atendente.</p>
        {mode !== "desligado" ? (
          <>
            <Link href={`/chat/${pool.id}`} className="btn btn--primary">Falar com atendente</Link>
            {mode === "simulado" && <p className="small muted" style={{ margin: 0 }}>Atendimento simulado neste ambiente de desenvolvimento. Exige cadastro verificado.</p>}
          </>
        ) : (
          <>
            <button type="button" className="btn btn--primary" aria-disabled="true" aria-describedby="chat-off">Falar com atendente</button>
            <p id="chat-off" className="small muted" style={{ margin: 0 }}>Atendimento desativado neste ambiente de desenvolvimento.</p>
          </>
        )}
      </div>
    </div>
  );
}
