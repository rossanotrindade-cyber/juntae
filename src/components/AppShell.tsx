import { Brand } from "./Brand";
import { NavLinks } from "./NavLinks";
import { OfflineIndicator } from "./OfflineIndicator";
import { DemoBadge } from "./DemoBadge";
import { hasRealResults } from "@/server/results/view";

/** Estrutura comum: navegação inferior (mobile) e lateral (≥1024 px). */
export async function AppShell({ children }: { children: React.ReactNode }) {
  const real = await hasRealResults();
  return (
    <div className="shell">
      <a href="#conteudo" className="skip-link">Pular para o conteúdo</a>
      <nav className="side-nav" aria-label="Navegação principal">
        <Brand />
        <NavLinks />
        <p className="side-nav__footer">{real ? "Resultados oficiais da Caixa (via API pública) · demais conteúdos em testes" : "Ambiente de desenvolvimento · dados fictícios"}</p>
      </nav>
      <div>
        <OfflineIndicator />
        <header className="topbar">
          <Brand showTagline={false} />
          {real ? <DemoBadge label="Em testes" title="App em fase de testes. Os resultados oficiais da Caixa chegam por uma API pública; outros conteúdos podem ser de demonstração." /> : <DemoBadge />}
        </header>
        <main id="conteudo" className="shell__main" tabIndex={-1}>
          {children}
        </main>
      </div>
      <nav className="bottom-nav" aria-label="Navegação principal (rodapé)">
        <NavLinks />
      </nav>
    </div>
  );
}
