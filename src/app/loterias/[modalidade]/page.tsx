import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MODALITY_IDS, getModality, type Modality } from "@/domain/modalities";
import { formatBRL, formatCivilDate } from "@/domain/format";
import { frequencyTable } from "@/domain/stats";
import { PLAN_LIMITS } from "@/domain/plans";
import type { Contest } from "@/fixtures/contests";
import { history as historyOf, fetchedAtOf } from "@/server/results/view";
import { Tabs } from "@/components/Tabs";
import { DrawView } from "@/components/DrawView";
import { ContestMeta, ContestStatusBadge, LastUpdated, ModalityAvatar } from "@/components/ContestBits";
import { DemoBanner } from "@/components/DemoBadge";
import { FavoriteToggle } from "@/components/Favorites";
import { StateView } from "@/components/StateView";
import { GeneratorPanel } from "./GeneratorPanel";

type Params = { modalidade: string };

export const revalidate = 300;

export function generateStaticParams(): Params[] {
  return MODALITY_IDS.map((modalidade) => ({ modalidade }));
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const m = getModality((await params).modalidade);
  return { title: m ? m.name : "Modalidade" };
}

export default async function ModalityPage({ params }: { params: Promise<Params> }) {
  const modality = getModality((await params).modalidade);
  if (!modality) notFound();
  const history = await historyOf(modality.id);
  const latest = history[0]!;

  return (
    <div className="page">
      <header className="page-header">
        <div className="row" style={{ justifyContent: "space-between" }}>
          <div className="mod-title">
            <ModalityAvatar modality={modality} />
            <h1 style={{ margin: 0 }}>{modality.name}</h1>
          </div>
          <FavoriteToggle id={modality.id} />
        </div>
        <p>{modality.summary}</p>
        <LastUpdated iso={fetchedAtOf(history.slice(0, 1))} source={latest.demo ? undefined : "Caixa (via API pública)"} />
      </header>
      {latest.demo ? <DemoBanner /> : <p className="small muted" style={{ margin: 0 }}>Fonte: resultados oficiais da Caixa, obtidos pela loteriascaixa-api (API pública). Confira sempre em loterias.caixa.gov.br.</p>}
      <Tabs
        label={`Seções de ${modality.name}`}
        tabs={[
          { id: "resultados", label: "Resultados", content: <ResultsPanel modality={modality} latest={latest} history={history} /> },
          { id: "estatisticas", label: "Estatísticas", content: <StatsPanel modality={modality} history={history} /> },
          { id: "gerador", label: "Gerador", content: <GeneratorPanel modality={modality.id} name={modality.name} /> },
          { id: "meus-jogos", label: "Meus jogos", content: <StateView kind="empty" title={`Seus jogos de ${modality.name}`} text="Veja todos os seus jogos, com status de conferência, em Meus jogos." action={<span className="row"><Link className="btn btn--primary" href={`/jogos/novo?modalidade=${modality.id}`}>Cadastrar jogo</Link><Link className="btn btn--outline" href="/jogos">Abrir Meus jogos</Link></span>} /> },
        ]}
      />
    </div>
  );
}

function ResultsPanel({ modality, latest, history }: { modality: Modality; latest: Contest; history: Contest[] }) {
  return (
    <div className="stack" style={{ gap: 16 }}>
      <article className="card" aria-labelledby="ultimo">
        <div className="card__head">
          <div>
            <h2 id="ultimo" style={{ margin: 0 }}>Último concurso</h2>
            <ContestMeta contest={latest} />
          </div>
          <ContestStatusBadge contest={latest} />
        </div>
        {latest.status === "provisional" && (
          <p className="demo-banner" role="note">Resultado provisório: pode mudar até a confirmação na fonte oficial.</p>
        )}
        <DrawView modality={modality.id} segments={latest.segments} />
      </article>

      <article className="card" aria-labelledby="rateio">
        <h2 id="rateio">Premiação (rateio)</h2>
        {latest.prizes ? <PrizeTable contest={latest} /> : (
          <StateView kind="updating" title="Rateio ainda não disponível" text="Os valores por faixa aparecem assim que forem publicados pela fonte." />
        )}
      </article>

      {latest.nextDraw && (
        <article className="card" aria-labelledby="proximo">
          <h2 id="proximo">Próximo sorteio</h2>
          <p style={{ margin: 0 }}>
            Concurso {latest.nextDraw.number} · {formatCivilDate(latest.nextDraw.date)}
            <br />
            {latest.nextDraw.estimatedPrize > 0 && <span className="muted small">Estimativa{latest.demo ? " fictícia" : " divulgada"}: {formatBRL(latest.nextDraw.estimatedPrize)}</span>}
          </p>
        </article>
      )}

      <section className="card" aria-labelledby="historico">
        <h2 id="historico">Histórico de concursos</h2>
        <p className="muted small">Histórico de resultados é livre para todos. Mostrando {history.length} concursos{latest.demo ? " fictícios" : ""}.</p>
        <ol className="list">
          {history.slice(1).map((c) => (
            <li key={c.number} style={{ padding: "12px 0" }}>
              <details>
                <summary className="row" style={{ justifyContent: "space-between", cursor: "pointer", minHeight: 44 }}>
                  <span><strong>Concurso {c.number}</strong> <span className="muted small">· {formatCivilDate(c.date)}</span></span>
                  <ContestStatusBadge contest={c} />
                </summary>
                <div style={{ paddingTop: 10 }} className="stack">
                  <DrawView modality={modality.id} segments={c.segments} />
                  {c.prizes && <PrizeTable contest={c} />}
                </div>
              </details>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}

function PrizeTable({ contest }: { contest: Contest }) {
  return (
    <div className="table-wrap" tabIndex={0} role="region" aria-label="Tabela com rolagem horizontal">
      <table className="table">
        <caption className="sr-only">Faixas de premiação do concurso {contest.number} {contest.demo ? " (valores fictícios)" : ""}</caption>
        <thead><tr><th scope="col">Faixa</th><th scope="col" className="num">Ganhadores</th><th scope="col" className="num">Prêmio por ganhador</th></tr></thead>
        <tbody>
          {contest.prizes!.map((p) => (
            <tr key={p.tier}>
              <td>{p.tier}</td>
              <td className="num">{p.winners === 0 ? "Acumulou" : p.winners.toLocaleString("pt-BR")}</td>
              <td className="num">{p.winners === 0 ? "—" : formatBRL(p.amountEach)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function StatsPanel({ modality, history }: { modality: Modality; history: Contest[] }) {
  const spec = modality.segments.find((s) => s.kind === "numbers");
  const window = Math.min(PLAN_LIMITS.free.statsWindowContests, history.length);
  if (!spec || spec.kind !== "numbers") {
    return <StateView kind="empty" title="Estatísticas específicas em construção" text={`As análises de ${modality.name} têm regras próprias e chegam na Fase C.`} />;
  }
  const { rows } = frequencyTable(history.slice(0, window), spec.key, spec.min, spec.max);
  const top = [...rows].sort((a, b) => b.count - a.count || a.value - b.value).slice(0, 8);
  return (
    <div className="card stack">
      <h2 style={{ margin: 0 }}>Frequência — {spec.label.toLowerCase()}</h2>
      <p className="muted small" style={{ margin: 0 }}>
        Janela: últimos {window} concursos (limite Free) · Fonte: {history[0]?.demo ? "base fictícia de demonstração" : "resultados públicos da Caixa"} · Percentual = ocorrências ÷ {window} concursos.
      </p>
      <div className="table-wrap" tabIndex={0} role="region" aria-label="Tabela com rolagem horizontal">
        <table className="table">
          <thead><tr><th scope="col">Número</th><th scope="col" className="num">Ocorrências</th><th scope="col" className="num">% dos concursos</th><th scope="col" className="num">Atraso (concursos)</th></tr></thead>
          <tbody>
            {top.map((r) => (
              <tr key={r.value}>
                <td>{String(r.value).padStart(spec.pad, "0")}</td>
                <td className="num">{r.count}</td>
                <td className="num">{(r.share * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%</td>
                <td className="num">{r.delay ?? `> ${window}`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="small muted" style={{ margin: 0 }}>Estatística descritiva do passado. Sorteios são independentes: frequência e atraso não preveem resultados.</p>
      <Link className="btn btn--outline" href={`/analises?modalidade=${modality.id}`}>Ver análise completa</Link>
    </div>
  );
}
