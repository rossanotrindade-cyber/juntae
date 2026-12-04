import type { Metadata } from "next";
import Link from "next/link";
import { poolStore } from "@/server/context";
import { chatMode } from "@/server/chat/availability";
import { MODALITIES } from "@/domain/modalities";
import { formatCivilDate } from "@/domain/format";
import { isEnabled } from "@/domain/feature-flags";
import { PageHeader } from "@/components/PageHeader";
import { DemoBanner } from "@/components/DemoBadge";
import { ModalityAvatar } from "@/components/ContestBits";
import { AvailabilityBadge } from "./AvailabilityBadge";
import { settingsStore } from "@/server/context";

const settingsHours = async () => (await settingsStore().get()).operatingHours;

export const metadata: Metadata = { title: "Bolão do Dia" };
export const dynamic = "force-dynamic";

const WEEKDAYS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];

export default async function PoolsPage() {
  const commercial = isEnabled("bolaoCommercial");
  const mode = await chatMode();
  const hours = await settingsHours();
  return (
    <div className="page">
      <PageHeader title="Bolão do Dia" subtitle="Bolões administrados com atendimento humano. Tire dúvidas com um atendente." />
      <DemoBanner>
        Vitrine de demonstração. {commercial ? "" : mode === "simulado" ? "Atendimento em modo simulado (desenvolvimento). " : "O atendimento comercial está desativado até a conclusão das autorizações necessárias. "}Nenhuma cota é vendida pelo app.
      </DemoBanner>
      <div className="card-grid">
        {(await poolStore().list()).map((p) => (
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
          {WEEKDAYS.map((d, i) => {
            const w = hours.filter((h) => h.weekday === i);
            return <li key={d} className="list-link"><span>{d}</span><span className="muted">{w.length ? w.map((h) => `${h.open} às ${h.close}`).join(", ") : "Sem atendimento"}</span></li>;
          })}
        </ul>
        <p className="small muted" style={{ margin: 0 }}>Horário de Brasília. Fora do horário, informamos a previsão de retorno, sem garantia de prazo.</p>
      </section>
    </div>
  );
}
