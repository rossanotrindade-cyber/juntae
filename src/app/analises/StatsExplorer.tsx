"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import type { ModalityId } from "@/domain/modalities";
import { PlusPreview } from "@/components/PlusPreview";
import { StateView } from "@/components/StateView";

type Row = { value: number; count: number; share: number; delay: number | null };
type Report = {
  plan: "free" | "plus"; window: number; maxWindow: number; available: number; from: number | null; to: number | null; notice: string;
  supported: boolean; message?: string;
  segment?: { label: string; pad: number; count: number };
  frequency?: Row[]; parity?: { evens: number; contests: number }[];
  plus?: null | {
    repeats: { contest: number; repeated: number[] }[];
    pairs: { pair: [number, number]; count: number }[];
    cycles: { completed: { from: number; to: number; length: number }[]; current: { from: number | null; missing: number[] } };
  };
};

const pct = (v: number) => `${(v * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;

export function StatsExplorer({ modalities }: { modalities: { id: ModalityId; name: string }[] }) {
  const initial = useSearchParams().get("modalidade");
  const [modality, setModality] = useState<ModalityId>(modalities.find((m) => m.id === initial)?.id ?? "mega-sena");
  const [window, setWindow] = useState(0);
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let alive = true;
    setReport(null); setError(false);
    fetch(`/api/estatisticas/${modality}${window ? `?janela=${window}` : ""}`, { credentials: "same-origin" })
      .then((r) => (r.ok ? (r.json() as Promise<Report>) : Promise.reject()))
      .then((d) => alive && setReport(d))
      .catch(() => alive && setError(true));
    return () => { alive = false; };
  }, [modality, window]);

  const pad = (n: number) => String(n).padStart(report?.segment?.pad ?? 2, "0");
  const windows = report ? [10, 20, 30, 50, 100].filter((w) => w < report.maxWindow).concat(report.maxWindow) : [];

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="card row" style={{ alignItems: "flex-end" }}>
        <div className="field" style={{ flex: "1 1 200px" }}>
          <label htmlFor="st-mod">Modalidade</label>
          <select id="st-mod" className="input" value={modality} onChange={(e) => { setModality(e.target.value as ModalityId); setWindow(0); }}>
            {modalities.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
        </div>
        <div className="field" style={{ flex: "1 1 160px" }}>
          <label htmlFor="st-win">Janela (concursos)</label>
          <select id="st-win" className="input" value={window || report?.window || 0} onChange={(e) => setWindow(Number(e.target.value))} disabled={!report}>
            {windows.map((w) => <option key={w} value={w}>Últimos {w}</option>)}
          </select>
        </div>
      </div>

      {error && <div className="card"><StateView kind="error" /></div>}
      {!report && !error && <div className="card"><StateView kind="loading" title="Calculando estatísticas" /></div>}
      {report && !report.supported && <div className="card"><StateView kind="empty" title="Em breve" text={report.message} /></div>}

      {report?.supported && report.frequency && (
        <>
          <p className="small muted" style={{ margin: 0 }} data-testid="stats-window">
            Concursos {report.from} a {report.to} ({report.window} concursos){report.plan === "free" ? ` · Plano Free: até ${report.maxWindow} concursos` : " · Plus: histórico completo disponível"} · Base fictícia de demonstração.
          </p>
          <FreqSection title="Mais frequentes" rows={[...report.frequency].sort((a, b) => b.count - a.count || a.value - b.value).slice(0, 10)} pad={pad} window={report.window} />
          <FreqSection title="Menos frequentes" rows={[...report.frequency].sort((a, b) => a.count - b.count || a.value - b.value).slice(0, 10)} pad={pad} window={report.window} />
          <FreqSection title="Maiores atrasos" rows={[...report.frequency].sort((a, b) => (b.delay ?? Infinity) - (a.delay ?? Infinity) || a.value - b.value).slice(0, 10)} pad={pad} window={report.window} />

          <section className="card stack" aria-labelledby="paridade">
            <h2 id="paridade" style={{ margin: 0 }}>Pares e ímpares</h2>
            <p className="small muted" style={{ margin: 0 }}>Em quantos concursos saíram N números pares.</p>
            <div className="table-wrap" tabIndex={0} role="region" aria-label="Distribuição de pares e ímpares">
              <table className="table">
                <thead><tr><th scope="col">Pares × ímpares</th><th scope="col" className="num">Concursos</th><th scope="col" className="num">% da janela</th></tr></thead>
                <tbody>
                  {report.parity!.filter((p) => p.contests > 0).map((p) => (
                    <tr key={p.evens}><td>{p.evens} × {report.segment!.count - p.evens}</td><td className="num">{p.contests}</td><td className="num">{pct(p.contests / report.window)}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {report.plus ? (
            <>
              <section className="card stack" aria-labelledby="heat">
                <div className="card__head" style={{ marginBottom: 0 }}><h2 id="heat" style={{ margin: 0 }}>Mapa de calor</h2><span className="badge badge--plus">Plus</span></div>
                <div className="heat" role="img" aria-label="Mapa de calor das ocorrências; os mesmos dados estão na tabela completa abaixo">
                  {report.frequency.map((r) => {
                    const max = Math.max(...report.frequency!.map((x) => x.count)) || 1;
                    const strong = r.count / max > 0.6;
                    const mix = strong ? 75 + Math.round((r.count / max - 0.6) * 60) : 6 + Math.round((r.count / max) * 30);
                    return <span key={r.value} title={`${pad(r.value)}: ${r.count}`} style={{ background: `color-mix(in srgb, var(--c-primary) ${mix}%, var(--c-surface))`, color: strong ? "var(--c-primary-ink)" : "var(--c-text)" }}>{pad(r.value)}</span>;
                  })}
                </div>
              </section>
              <section className="card stack" aria-labelledby="rep">
                <div className="card__head" style={{ marginBottom: 0 }}><h2 id="rep" style={{ margin: 0 }}>Dezenas repetidas</h2><span className="badge badge--plus">Plus</span></div>
                <p className="small muted" style={{ margin: 0 }}>Números de cada concurso que também saíram no concurso anterior.</p>
                <ul className="list">
                  {report.plus.repeats.slice(0, 10).map((r) => (
                    <li key={r.contest} className="row" style={{ justifyContent: "space-between", padding: "6px 0" }}>
                      <span>Concurso {r.contest}</span><span className="mono">{r.repeated.length ? r.repeated.map(pad).join(" ") : "nenhuma"}</span>
                    </li>
                  ))}
                </ul>
              </section>
              <section className="card stack" aria-labelledby="pairs">
                <div className="card__head" style={{ marginBottom: 0 }}><h2 id="pairs" style={{ margin: 0 }}>Pares que mais saíram juntos</h2><span className="badge badge--plus">Plus</span></div>
                <ul className="list">
                  {report.plus.pairs.map((p) => (
                    <li key={p.pair.join("-")} className="row" style={{ justifyContent: "space-between", padding: "6px 0" }}>
                      <span className="mono">{p.pair.map(pad).join(" e ")}</span><span>{p.count} concursos</span>
                    </li>
                  ))}
                </ul>
              </section>
              <section className="card stack" aria-labelledby="cyc">
                <div className="card__head" style={{ marginBottom: 0 }}><h2 id="cyc" style={{ margin: 0 }}>Ciclos</h2><span className="badge badge--plus">Plus</span></div>
                <p className="small muted" style={{ margin: 0 }}>Definição: um ciclo fecha quando todos os números possíveis saíram pelo menos uma vez, contando a partir do concurso mais antigo da janela.</p>
                {report.plus.cycles.completed.length ? (
                  <ul className="list">
                    {report.plus.cycles.completed.map((c) => <li key={c.from} style={{ padding: "6px 0" }}>Concursos {c.from} a {c.to}: {c.length} concursos</li>)}
                  </ul>
                ) : <p className="small" style={{ margin: 0 }}>Nenhum ciclo completo nesta janela.</p>}
                <p className="small" style={{ margin: 0 }}>Ciclo atual{report.plus.cycles.current.from ? ` (desde o concurso ${report.plus.cycles.current.from})` : ""}: ainda faltam {report.plus.cycles.current.missing.length} números{report.plus.cycles.current.missing.length ? ` (${report.plus.cycles.current.missing.map(pad).join(" ")})` : ""}.</p>
              </section>
            </>
          ) : (
            <div className="card-grid">
              <PlusPreview title="Mapa de calor" description="Quantas vezes cada número saiu no período escolhido, com tabela equivalente para leitores de tela." />
              <PlusPreview title="Dezenas repetidas" description="Quantos números se repetiram de um concurso para o seguinte, ao longo do histórico completo." />
              <PlusPreview title="Grupos e ciclos" description="Pares que saíram juntos e ciclos históricos, com a definição usada em cada cálculo." />
            </div>
          )}

          <details className="card">
            <summary style={{ cursor: "pointer", minHeight: 44 }}>Tabela completa ({report.frequency.length} números)</summary>
            <FreqTable rows={report.frequency} pad={pad} window={report.window} label="Frequência de todos os números" />
          </details>
          <p className="small muted" style={{ margin: 0 }}>{report.notice}</p>
          {report.plan === "free" && <Link href="/planos" className="btn btn--accent">Ver o histórico completo com o Plus</Link>}
        </>
      )}
    </div>
  );
}

function FreqSection({ title, rows, pad, window }: { title: string; rows: Row[]; pad: (n: number) => string; window: number }) {
  const id = title.toLowerCase().replace(/\s+/g, "-");
  return (
    <section className="card stack" aria-labelledby={id}>
      <h2 id={id} style={{ margin: 0 }}>{title}</h2>
      <FreqTable rows={rows} pad={pad} window={window} label={title} />
    </section>
  );
}

function FreqTable({ rows, pad, window, label }: { rows: Row[]; pad: (n: number) => string; window: number; label: string }) {
  return (
    <div className="table-wrap" tabIndex={0} role="region" aria-label={label}>
      <table className="table">
        <thead><tr><th scope="col">Número</th><th scope="col" className="num">Ocorrências</th><th scope="col" className="num">% dos concursos</th><th scope="col" className="num">Atraso</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.value}><td>{pad(r.value)}</td><td className="num">{r.count}</td><td className="num">{pct(r.share)}</td><td className="num">{r.delay ?? `> ${window}`}</td></tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
