/** Estados explícitos (§2): carregamento, vazio, offline, erro e atualização. */
type Kind = "loading" | "empty" | "offline" | "error" | "updating";

const defaults: Record<Kind, { icon: string; title: string; text: string }> = {
  loading: { icon: "…", title: "Carregando", text: "Buscando as informações mais recentes." },
  empty: { icon: "○", title: "Nada por aqui ainda", text: "Quando houver conteúdo, ele aparece nesta área." },
  offline: { icon: "⚡", title: "Sem conexão", text: "Mostramos o que estava salvo no aparelho, com a data da última atualização." },
  error: { icon: "!", title: "Algo deu errado", text: "Não foi possível carregar agora. Tente novamente em instantes." },
  updating: { icon: "↻", title: "Atualizando", text: "Há informações novas sendo verificadas." },
};

export function StateView({ kind, title, text, action }: { kind: Kind; title?: string; text?: string; action?: React.ReactNode }) {
  const d = defaults[kind];
  return (
    <div className={`state state--${kind}`} role={kind === "error" ? "alert" : "status"} aria-busy={kind === "loading" || undefined}>
      <span className="state__icon" aria-hidden="true">{d.icon}</span>
      <strong>{title ?? d.title}</strong>
      <p className="muted small" style={{ margin: 0 }}>{text ?? d.text}</p>
      {kind === "loading" && (
        <div style={{ width: "min(100%, 280px)", display: "grid", gap: 8 }} aria-hidden="true">
          <div className="skeleton" /><div className="skeleton" style={{ width: "70%" }} />
        </div>
      )}
      {action}
    </div>
  );
}
