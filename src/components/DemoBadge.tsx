export function DemoBadge({ label = "Dados fictícios" }: { label?: string }) {
  return (
    <span className="badge badge--demo" title="Conteúdo de demonstração. Não corresponde a sorteios reais.">
      <span aria-hidden="true">●</span> {label}
    </span>
  );
}

export function DemoBanner({ children }: { children?: React.ReactNode }) {
  return (
    <p className="demo-banner" role="note">
      <span aria-hidden="true">⚠</span>
      <span>
        {children ??
          "Ambiente de desenvolvimento: todos os concursos, números e valores desta tela são fictícios e servem só para demonstração."}
      </span>
    </p>
  );
}
