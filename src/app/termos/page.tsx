import type { Metadata } from "next";
import { PageHeader } from "@/components/PageHeader";
import { LEGAL_VERSIONS } from "@/server/auth/policy";

export const metadata: Metadata = { title: "Termos de uso" };

export default function TermsPage() {
  return (
    <div className="page">
      <PageHeader title="Termos de uso" subtitle={`Versão ${LEGAL_VERSIONS.terms} · rascunho de desenvolvimento, sujeito a revisão jurídica.`} />
      <article className="card stack">
        <p style={{ margin: 0 }}>O Juntaê é um app de análises, estatísticas e organização de resultados de loterias. Não realiza, não intermedeia e não vende apostas ou cotas, e não é a Caixa.</p>
        <p style={{ margin: 0 }}>Uso exclusivo para maiores de 18 anos. A conferência de jogos é indicativa e não comprova posse de bilhete nem direito a prêmio.</p>
        <p style={{ margin: 0 }}>Estatísticas descrevem o passado e não preveem resultados futuros.</p>
      </article>
    </div>
  );
}
