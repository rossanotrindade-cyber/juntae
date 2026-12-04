/**
 * Contrato de planos aprovado (superprompt §3). Fonte única de limites para UI e, nas próximas fases,
 * para a validação no servidor. A interface NUNCA é a única barreira: estes números serão reaplicados no backend.
 */

export type PlanId = "free" | "plus";
export type Billing = "monthly" | "annual";

export const PLAN_LIMITS = {
  free: { manualGames: 5, scansPerMonth: 3, statsWindowContests: 20 },
  plus: { manualGames: Infinity, scansPerMonth: 30, statsWindowContests: Infinity },
} as const satisfies Record<PlanId, { manualGames: number; scansPerMonth: number; statsWindowContests: number }>;

export const PLUS_PRICES = {
  monthly: { amount: 19.9, label: "Plus mensal", period: "por mês", chargedEvery: "mês" },
  annual: {
    amount: 119.9,
    label: "Plus anual",
    period: "por ano, cobrado integralmente",
    chargedEvery: "ano",
    /** Equivalente mensal informativo (R$ 119,90 / 12 ≈ R$ 9,99). */
    monthlyEquivalent: 9.99,
  },
} as const;

/** Economia do anual frente a 12 mensalidades, em fração (≈0,498). */
export function annualSavingsRatio(): number {
  return 1 - PLUS_PRICES.annual.amount / (PLUS_PRICES.monthly.amount * 12);
}

export type FeatureAvailability = "free" | "plus" | "free-limited" | "phase-2" | "excluded";

export interface FeatureRow {
  feature: string;
  free: string;
  plus: string;
  availability: FeatureAvailability;
}

export const FEATURE_MATRIX: FeatureRow[] = [
  { feature: "Resultados, histórico de concursos, calendário e premiações", free: "Incluído", plus: "Incluído", availability: "free" },
  { feature: "Notificações de resultados", free: "Incluído", plus: "Incluído", availability: "free" },
  { feature: "Cadastro manual de jogos", free: "Até 5 jogos", plus: "Ilimitado", availability: "free-limited" },
  { feature: "Scanner de comprovantes", free: "3 leituras/mês", plus: "30 leituras/mês", availability: "free-limited" },
  { feature: "Conferência automática", free: "Incluído", plus: "Incluído", availability: "free" },
  { feature: "Conferência em lote", free: "—", plus: "Incluído", availability: "plus" },
  { feature: "Histórico completo de premiações e Teimosinha", free: "Incluído", plus: "Incluído", availability: "free" },
  { feature: "Backup na nuvem", free: "—", plus: "Incluído", availability: "plus" },
  { feature: "Frequência e atraso", free: "Últimos 20 concursos", plus: "Histórico completo", availability: "free-limited" },
  { feature: "Pares e ímpares", free: "Últimos 20 concursos", plus: "Histórico completo", availability: "free-limited" },
  { feature: "Mapa de calor, repetidas, grupos, ciclos e relatório do jogo", free: "Prévia demonstrativa", plus: "Incluído", availability: "plus" },
  { feature: "Gerador aleatório", free: "Incluído", plus: "Incluído", availability: "free" },
  { feature: "Gerador com filtros, desdobramentos, exportação PDF/TXT e importação", free: "Prévia demonstrativa", plus: "Incluído", availability: "plus" },
  { feature: "Modo escuro, tamanho de fonte, favoritos e Bolão do Dia", free: "Incluído", plus: "Incluído", availability: "free" },
];
