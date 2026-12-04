import type { Contest } from "@/fixtures/contests";
import type { Modality } from "@/domain/modalities";
import { formatCivilDate, formatDateTimeBR } from "@/domain/format";

export function ModalityAvatar({ modality }: { modality: Modality }) {
  return (
    <span className="mod-avatar" style={{ background: modality.accent }} aria-hidden="true">
      {modality.monogram}
    </span>
  );
}

/** Nunca apresentar resultado provisório como definitivo, nem dado antigo como novo (§4). */
export function ContestStatusBadge({ contest }: { contest: Contest }) {
  switch (contest.status) {
    case "provisional":
      return <span className="badge badge--provisional">Resultado provisório</span>;
    case "awaiting-prizes":
      return <span className="badge badge--pending">Aguardando rateio</span>;
    default:
      return <span className="badge badge--ok">Publicado</span>;
  }
}

export function ContestMeta({ contest }: { contest: Contest }) {
  return (
    <p className="muted small" style={{ margin: 0 }}>
      Concurso {contest.number} · {formatCivilDate(contest.date)}
    </p>
  );
}

export function LastUpdated({ iso, source = "Base fictícia de demonstração" }: { iso: string; source?: string }) {
  return (
    <p className="muted small" style={{ margin: 0 }}>
      Atualizado em <time dateTime={iso}>{formatDateTimeBR(iso)}</time> (horário de Brasília) · Fonte: {source}
    </p>
  );
}
