import Link from "next/link";
import { PlusViewTracker } from "./Analytics";

/** Prévia demonstrativa rotulada de ferramenta Plus: explica o valor antes do CTA (§3). */
export function PlusPreview({ title, description, children }: { title: string; description: string; children?: React.ReactNode }) {
  return (
    <article className="card plus-preview" aria-labelledby={`pp-${slug(title)}`}>
      <div className="card__head">
        <h3 id={`pp-${slug(title)}`} style={{ margin: 0 }}>{title}</h3>
        <span className="row" style={{ gap: 6 }}>
          <span className="badge badge--plus">Plus</span>
          <span className="badge badge--demo">Exemplo fictício</span>
        </span>
      </div>
      <p className="muted small">{description}</p>
      {children}
      <PlusViewTracker feature={slug(title).slice(0, 40)} />
      <p className="small muted">Estatística descritiva do passado. Não indica nem aumenta a chance de resultados futuros.</p>
      <Link href="/planos" className="btn btn--accent">Conhecer o Plus</Link>
    </article>
  );
}

function slug(s: string) {
  return s.toLowerCase().normalize("NFD").replace(/[^\w]+/g, "-");
}
