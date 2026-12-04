import { Brand } from "./Brand";
import { NavLinks } from "./NavLinks";
import { OfflineIndicator } from "./OfflineIndicator";
import { DemoBadge } from "./DemoBadge";

/** Estrutura comum: navegação inferior (mobile) e lateral (≥1024 px). */
export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="shell">
      <a href="#conteudo" className="skip-link">Pular para o conteúdo</a>
      <nav className="side-nav" aria-label="Navegação principal">
        <Brand />
        <NavLinks />
        <p className="side-nav__footer">Ambiente de desenvolvimento · dados fictícios</p>
      </nav>
      <div>
        <OfflineIndicator />
        <header className="topbar">
          <Brand showTagline={false} />
          <DemoBadge />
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
