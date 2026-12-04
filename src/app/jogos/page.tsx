import type { Metadata } from "next";
import Link from "next/link";
import { MODALITY_LIST } from "@/domain/modalities";
import { PLAN_LIMITS } from "@/domain/plans";
import { PageHeader } from "@/components/PageHeader";
import { StateView } from "@/components/StateView";

export const metadata: Metadata = { title: "Meus jogos" };

const STATUSES = ["Aguardando sorteio", "Aguardando rateio", "Prêmio identificado", "Conferido sem prêmio"];

export default function GamesPage() {
  return (
    <div className="page">
      <PageHeader title="Meus jogos" subtitle="Cadastre, fotografe e acompanhe a conferência dos seus jogos." />
      <div className="row">
        <Link href="/jogos/novo" className="btn btn--primary">Cadastrar jogo</Link>
        <Link href="/jogos/conferir" className="btn btn--outline">Conferir jogo</Link>
        <Link href="/jogos/scanner" className="btn btn--outline">Ler comprovante</Link>
        <Link href="/jogos/premios" className="btn btn--ghost">Histórico de prêmios</Link>
      </div>

      <section className="section" aria-labelledby="filtros">
        <h2 id="filtros" className="sr-only">Filtros</h2>
        <div className="chips" role="group" aria-label="Filtrar por modalidade">
          <button type="button" className="chip" aria-pressed="true">Todas</button>
          {MODALITY_LIST.map((m) => (
            <button key={m.id} type="button" className="chip" aria-pressed="false" disabled title="Filtros chegam com os jogos na Fase C">
              {m.name}
            </button>
          ))}
        </div>
        <div className="chips chips--wrap" role="group" aria-label="Filtrar por status">
          {STATUSES.map((s) => <span key={s} className="badge badge--off">{s}</span>)}
        </div>
      </section>

      <div className="card">
        <StateView
          kind="empty"
          title="Você ainda não tem jogos"
          text={`No plano Free você pode guardar até ${PLAN_LIMITS.free.manualGames} jogos neste aparelho. Para salvar, pediremos um cadastro rápido.`}
          action={<Link href="/jogos/novo" className="btn btn--primary">Cadastrar primeiro jogo</Link>}
        />
      </div>
      <p className="small muted">A conferência é indicativa e não comprova posse do bilhete nem direito ao recebimento de prêmio.</p>
    </div>
  );
}
