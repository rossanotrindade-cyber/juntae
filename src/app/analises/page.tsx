import type { Metadata } from "next";
import Link from "next/link";
import { MODALITY_LIST } from "@/domain/modalities";
import { PLAN_LIMITS } from "@/domain/plans";
import { PageHeader } from "@/components/PageHeader";
import { PlusPreview } from "@/components/PlusPreview";
import { DemoBanner } from "@/components/DemoBadge";

export const metadata: Metadata = { title: "Análises" };

/** Valores 100% fictícios, fixos, apenas para ilustrar o formato do mapa de calor. */
const HEAT_DEMO = [3, 1, 4, 1, 5, 2, 0, 3, 4, 2, 1, 5, 3, 2, 4, 0, 1, 3, 2, 5];

/** Dois patamares para manter contraste AA: tons claros com texto escuro, tons fortes com texto claro. */
function heatPct(v: number) {
  return v <= 2 ? 8 + v * 10 : 80 + (v - 3) * 10;
}

export default function AnalyticsPage() {
  return (
    <div className="page">
      <PageHeader title="Análises" subtitle="Estatísticas descritivas do histórico. Ajudam a conhecer o passado; não preveem sorteios." />
      <DemoBanner />

      <section className="section" aria-labelledby="free">
        <h2 id="free">Grátis: frequência, atraso e pares/ímpares</h2>
        <p className="muted small" style={{ margin: 0 }}>
          Janela Free: últimos {PLAN_LIMITS.free.statsWindowContests} concursos. Escolha a modalidade e abra a aba Estatísticas.
        </p>
        <div className="chips">
          {MODALITY_LIST.map((m) => (
            <Link key={m.id} className="chip" href={`/loterias/${m.id}`}>{m.name}</Link>
          ))}
        </div>
      </section>

      <section className="section" aria-labelledby="plus">
        <h2 id="plus">Ferramentas Plus</h2>
        <div className="card-grid">
          <PlusPreview title="Mapa de calor" description="Visualize quantas vezes cada número saiu no período escolhido, com tabela equivalente para leitores de tela.">
            <div role="img" aria-label="Exemplo fictício de mapa de calor com 20 números" style={{ display: "grid", gridTemplateColumns: "repeat(10, 1fr)", gap: 4, marginBottom: 12 }}>
              {HEAT_DEMO.map((v, i) => (
                <span key={i} className="small" style={{ display: "grid", placeItems: "center", aspectRatio: "1", borderRadius: 6, fontWeight: 700, background: `color-mix(in srgb, var(--c-primary) ${heatPct(v)}%, var(--c-surface))`, color: v >= 3 ? "var(--c-primary-ink)" : "var(--c-text)" }}>
                  {String(i + 1).padStart(2, "0")}
                </span>
              ))}
            </div>
          </PlusPreview>
          <PlusPreview title="Dezenas repetidas" description="Quantos números se repetiram de um concurso para o seguinte, ao longo do histórico completo." />
          <PlusPreview title="Grupos e ciclos" description="Pares e trios que saíram juntos e ciclos históricos documentados, com a definição usada em cada cálculo." />
          <PlusPreview title="Relatório do jogo" description="Como os números de um jogo seu se comportaram no histórico, com as regras da modalidade." />
        </div>
      </section>
    </div>
  );
}
