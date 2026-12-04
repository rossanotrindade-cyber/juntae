export interface NavItem {
  href: string;
  label: string;
  icon: "home" | "games" | "analytics" | "pool" | "profile";
  /** Prefixos de rota que marcam o item como ativo. */
  match: string[];
}

/** Navegação principal (superprompt §2): Início, Jogos, Análises, Bolão, Perfil. */
export const MAIN_NAV: NavItem[] = [
  { href: "/", label: "Início", icon: "home", match: ["/", "/loterias"] },
  { href: "/jogos", label: "Jogos", icon: "games", match: ["/jogos"] },
  { href: "/analises", label: "Análises", icon: "analytics", match: ["/analises"] },
  { href: "/bolao", label: "Bolão", icon: "pool", match: ["/bolao", "/chat"] },
  { href: "/perfil", label: "Perfil", icon: "profile", match: ["/perfil", "/planos", "/assinatura", "/privacidade", "/instalar", "/entrar", "/termos"] },
];

export function isNavActive(item: NavItem, pathname: string): boolean {
  return item.match.some((prefix) => (prefix === "/" ? pathname === "/" : pathname === prefix || pathname.startsWith(`${prefix}/`)));
}

export const ADMIN_MODULES = [
  { slug: "dashboard", name: "Dashboard" },
  { slug: "usuarios", name: "Usuários" },
  { slug: "assinaturas", name: "Assinaturas" },
  { slug: "funil", name: "Funil de conversão" },
  { slug: "bolao", name: "Bolão do Dia" },
  { slug: "atendimento", name: "Central de atendimento" },
  { slug: "resultados", name: "Monitoramento dos resultados" },
  { slug: "custos", name: "Custos operacionais" },
  { slug: "configuracoes", name: "Configurações gerais" },
  { slug: "permissoes", name: "Permissões da equipe" },
] as const;
