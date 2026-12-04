import type { Metadata } from "next";
import Link from "next/link";
import { POOLS, OPERATING_HOURS } from "@/fixtures/pools";
import { MODALITIES } from "@/domain/modalities";
import { formatCivilDate } from "@/domain/format";
import { isEnabled } from "@/domain/feature-flags";
import { PageHeader } from "@/components/PageHeader";
import { DemoBanner } from "@/components/DemoBadge";
import { ModalityAvatar } from "@/components/ContestBits";
import { AvailabilityBadge } from "./AvailabilityBadge";

export const metadata: Metadata = { title: "Bolão do Dia" };

export default function PoolsPage() {
  const commercial = isEnabled("bolaoCommercial");
  return (
    <div className="page">
      <PageHeader title="Bolão do Dia" subtitle="Bolões administrados com atendimento humano. Tire dúvidas com um atendente." />
      <DemoBanner>
        Vitrine de demonstração. {commercial ? "" : "O atendimento comercial está desativado até a conclusão das autorizações necessárias. "}Nenhuma cota é vendida pelo app.
      </DemoBanner>
      <div className="card-grid">
        {POOLS.map((p) => (
          <Link key={p.id} href={`/bolao/${p.id}`} className="card card--link">
            <div className="card__head">
              <div className="mod-title">
                <ModalityAvatar modality={MODALITIES[p.modality]} />
                <div>
                  <strong>{p.title}</strong>
                  <span className="muted small">Concurso {p.contestNumber} · {formatCivilDate(p.drawDate)}</span>
                </div>
              </div>
              <AvailabilityBadge value={p.availability} />
            </div>
            <p className="muted small" style={{ margin: 0 }}>{p.description}</p>
          </Link>
        ))}
      </div>
      <section className="card" aria-labelledby="horarios">
        <h2 id="horarios">Horários de atendimento</h2>
        <ul className="list">
          {OPERATING_HOURS.map((h) => (
            <li key={h.days} className="list-link"><span>{h.days}</span><span className="muted">{h.hours}</span></li>
          ))}
        </ul>
        <p className="small muted" style={{ margin: 0 }}>Horários fictícios. Fora do horário, informamos a previsão de retorno, sem garantia de prazo.</p>
      </section>
    </div>
  );
}
