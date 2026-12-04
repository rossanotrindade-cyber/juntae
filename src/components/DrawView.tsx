import { padNumber, type SegmentValue } from "@/domain/draw";
import { MODALITIES, MONTHS_PT, type ModalityId } from "@/domain/modalities";

/** Renderização específica por modalidade: dezenas, sorteios duplos, colunas, bilhetes, mês, time, trevos e partidas. */
export function DrawView({ modality, segments, compact = false }: { modality: ModalityId; segments: SegmentValue[]; compact?: boolean }) {
  const specs = MODALITIES[modality].segments;
  return (
    <div>
      {specs.map((spec) => {
        const seg = segments.find((s) => s.key === spec.key);
        if (!seg) return null;
        const showLabel = specs.length > 1 || spec.kind !== "numbers";
        return (
          <div className="segment" key={spec.key}>
            {showLabel && <div className="segment__label" id={`lbl-${modality}-${spec.key}`}>{spec.label}</div>}
            <SegmentBody seg={seg} spec={spec} compact={compact} labelId={showLabel ? `lbl-${modality}-${spec.key}` : undefined} />
          </div>
        );
      })}
    </div>
  );
}

function SegmentBody({ seg, spec, compact, labelId }: { seg: SegmentValue; spec: (typeof MODALITIES)[ModalityId]["segments"][number]; compact: boolean; labelId?: string }) {
  switch (seg.kind) {
    case "numbers": {
      const pad = spec.kind === "numbers" ? spec.pad : 2;
      const clover = spec.key === "trevos";
      return (
        <ul className="balls" aria-labelledby={labelId} aria-label={labelId ? undefined : spec.label}>
          {seg.values.map((n) => (
            <li key={n} className={`ball${clover ? " ball--clover" : ""}`}>
              {clover && <span className="sr-only">Trevo </span>}
              {padNumber(n, pad)}
            </li>
          ))}
        </ul>
      );
    }
    case "columns":
      return (
        <ol className="balls" aria-labelledby={labelId}>
          {seg.values.map((n, i) => (
            <li key={i} className="ball ball--column" aria-label={`Coluna ${i + 1}: ${n}`}>{n}</li>
          ))}
        </ol>
      );
    case "tickets":
      return (
        <ol className="stack" style={{ listStyle: "none", padding: 0, margin: 0 }} aria-labelledby={labelId}>
          {(compact ? seg.values.slice(0, 1) : seg.values).map((t, i) => (
            <li key={i} className="row">
              <span className="muted small" style={{ minWidth: 72 }}>{i + 1}º prêmio</span>
              <span className="ticket">{t}</span>
            </li>
          ))}
        </ol>
      );
    case "month":
      return <span className="badge badge--pending" style={{ fontSize: "0.9rem" }}>{MONTHS_PT[seg.value - 1]}</span>;
    case "team":
      return <span className="badge badge--pending" style={{ fontSize: "0.9rem" }}>{seg.name}</span>;
    case "matches":
      return (
        <div className="table-wrap" tabIndex={0} role="region" aria-label="Tabela com rolagem horizontal">
          <table className="table">
            <caption className="sr-only">Resultado das partidas (1 = mandante, X = empate, 2 = visitante)</caption>
            <thead><tr><th scope="col">#</th><th scope="col">Partida</th><th scope="col" className="num">Resultado</th></tr></thead>
            <tbody>
              {(compact ? seg.values.slice(0, 3) : seg.values).map((m, i) => (
                <tr key={i}>
                  <td>{i + 1}</td>
                  <td>{m.home} × {m.away}</td>
                  <td className="num"><strong>{m.outcome === "X" ? "Empate (X)" : `Coluna ${m.outcome}`}</strong></td>
                </tr>
              ))}
            </tbody>
          </table>
          {compact && seg.values.length > 3 && <p className="muted small">+ {seg.values.length - 3} partidas no detalhe</p>}
        </div>
      );
  }
}
