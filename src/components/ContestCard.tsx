import Link from "next/link";
import type { Contest } from "@/fixtures/contests";
import { MODALITIES } from "@/domain/modalities";
import { formatBRL, formatCivilDate } from "@/domain/format";
import { DrawView } from "./DrawView";
import { ContestMeta, ContestStatusBadge, ModalityAvatar } from "./ContestBits";

export function ContestCard({ contest }: { contest: Contest }) {
  const modality = MODALITIES[contest.modality];
  return (
    <article className="card" aria-labelledby={`cc-${contest.modality}`}>
      <div className="card__head">
        <div className="mod-title">
          <ModalityAvatar modality={modality} />
          <div>
            <strong id={`cc-${contest.modality}`}>{modality.name}</strong>
            <ContestMeta contest={contest} />
          </div>
        </div>
        <ContestStatusBadge contest={contest} />
      </div>
      <DrawView modality={contest.modality} segments={contest.segments} compact />
      {contest.status === "published" && contest.accumulated && (
        <p className="small" style={{ margin: "10px 0 0" }}><strong>Acumulou</strong> na faixa principal{contest.demo ? " (fictício)" : ""}.</p>
      )}
      {contest.nextDraw && (
        <p className="muted small" style={{ margin: "10px 0 0" }}>
          Próximo: {formatCivilDate(contest.nextDraw.date)}{contest.nextDraw.estimatedPrize > 0 && <> · estimativa{contest.demo ? " fictícia" : ""} {formatBRL(contest.nextDraw.estimatedPrize)}</>}
        </p>
      )}
      <div className="row" style={{ marginTop: 12 }}>
        <Link className="btn btn--outline" href={`/loterias/${contest.modality}`}>
          Ver detalhes<span className="sr-only"> de {modality.name}</span>
        </Link>
      </div>
    </article>
  );
}
