import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getPool, POOLS } from "@/fixtures/pools";
import { MODALITIES } from "@/domain/modalities";
import { formatCivilDate } from "@/domain/format";
import { isEnabled } from "@/domain/feature-flags";
import { PageHeader } from "@/components/PageHeader";
import { DemoBanner } from "@/components/DemoBadge";
import { AvailabilityBadge } from "../AvailabilityBadge";

export function generateStaticParams() {
  return POOLS.map((p) => ({ id: p.id }));
}

export const metadata: Metadata = { title: "Detalhe do bolão" };

export default async function PoolDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const pool = getPool((await params).id);
  if (!pool) notFound();
  const commercial = isEnabled("bolaoCommercial");
  return (
    <div className="page">
      <PageHeader title={pool.title} subtitle={`${MODALITIES[pool.modality].name} · concurso ${pool.contestNumber} · sorteio em ${formatCivilDate(pool.drawDate)}`} />
      <DemoBanner />
      <div className="card stack">
        <div><AvailabilityBadge value={pool.availability} /></div>
        <p style={{ margin: 0 }}>{pool.description}</p>
        <p className="small muted" style={{ margin: 0 }}>A disponibilidade é indicativa e não reserva participação. Condições são explicadas pelo atendente.</p>
        {commercial ? (
          <Link href={`/chat/${pool.id}`} className="btn btn--primary">Falar com atendente</Link>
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
