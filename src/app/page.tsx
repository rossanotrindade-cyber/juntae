import Link from "next/link";
import { MODALITIES, MODALITY_IDS } from "@/domain/modalities";
import { formatCivilDate, weekdayOf } from "@/domain/format";
import { FIXTURE_FETCHED_AT, latestContest, upcomingDraws } from "@/fixtures/contests";
import { ContestCard } from "@/components/ContestCard";
import { DemoBanner } from "@/components/DemoBadge";
import { LastUpdated, ModalityAvatar } from "@/components/ContestBits";
import { FavoritesStrip } from "@/components/Favorites";
import { InstallInvite } from "@/components/InstallInvite";
import { OnboardingGate } from "@/components/OnboardingGate";
import { Icon } from "@/components/Icon";

export default function HomePage() {
  const latest = MODALITY_IDS.map((id) => latestContest(id)).sort((a, b) => b.date.localeCompare(a.date));
  const upcoming = upcomingDraws();
  const nextDate = upcoming[0]!.date;
  const nextDay = upcoming.filter((d) => d.date === nextDate);

  return (
    <div className="page">
      <OnboardingGate />
      <header className="page-header">
        <h1>Resultados</h1>
        <LastUpdated iso={FIXTURE_FETCHED_AT} />
      </header>
      <DemoBanner />

      <section className="section" aria-labelledby="ultimos">
        <div className="section__head">
          <h2 id="ultimos">Últimos concursos</h2>
          <span className="muted small">{latest.length} modalidades</span>
        </div>
        <div className="card-grid">
          {latest.map((c) => <ContestCard key={c.modality} contest={c} />)}
        </div>
      </section>

      <section className="section" aria-labelledby="calendario">
        <div className="section__head">
          <h2 id="calendario">Calendário</h2>
          <span className="muted small">Próximos sorteios fictícios · {weekdayOf(nextDate)}, {formatCivilDate(nextDate)}</span>
        </div>
        <div className="card">
          <ul className="list">
            {nextDay.map((d) => (
              <li key={d.modality}>
                <Link className="list-link" href={`/loterias/${d.modality}`}>
                  <span className="mod-title">
                    <ModalityAvatar modality={MODALITIES[d.modality]} />
                    <span>
                      <strong>{MODALITIES[d.modality].name}</strong>
                      <span className="muted small">Concurso {d.number}</span>
                    </span>
                  </span>
                  <Icon name="chevron" />
                </Link>
              </li>
            ))}
          </ul>
          <details style={{ marginTop: 8 }}>
            <summary className="btn btn--ghost">Ver todos os próximos sorteios</summary>
            <ul className="list">
              {upcoming.map((d) => (
                <li key={d.modality} className="list-link">
                  <span>{MODALITIES[d.modality].name} · concurso {d.number}</span>
                  <span className="muted small">{formatCivilDate(d.date)}</span>
                </li>
              ))}
            </ul>
          </details>
        </div>
      </section>

      <section className="section" aria-labelledby="favoritos">
        <h2 id="favoritos">Favoritos</h2>
        <FavoritesStrip />
      </section>

      <Link href="/jogos/scanner" className="card card--link row" style={{ justifyContent: "space-between", flexWrap: "nowrap" }}>
        <span className="row">
          <Icon name="camera" />
          <span>
            <strong>Fotografe e confira</strong>
            <span className="muted small" style={{ display: "block" }}>Leia um comprovante pela câmera ou galeria</span>
          </span>
        </span>
        <Icon name="chevron" />
      </Link>

      <InstallInvite />
    </div>
  );
}
