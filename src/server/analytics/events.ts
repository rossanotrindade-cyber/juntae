/**
 * Eventos de produto minimizados (§11). Lista fechada de nomes; propriedades filtradas por lista
 * permitida. Nunca telefone, nome ou números de jogos. "instalacao_detectada" não equivale a todas as instalações.
 */
export const EVENT_NAMES = [
  "visita", "onboarding_concluido", "onboarding_pulado", "instalacao_detectada", "cadastro_verificado",
  "primeiro_ocr_valido", "usuario_ativo", "plus_visualizado", "checkout_iniciado", "pagamento_confirmado",
  "cancelamento", "chat_aberto", "chat_assumido", "chat_encerrado",
] as const;
export type EventName = (typeof EVENT_NAMES)[number];

/** Eventos que só o servidor registra (o cliente não pode forjar). */
export const SERVER_ONLY: EventName[] = ["cadastro_verificado", "primeiro_ocr_valido", "pagamento_confirmado", "cancelamento", "chat_aberto", "chat_assumido", "chat_encerrado"];

const ALLOWED_PROPS = new Set(["modality", "billing", "plan", "source", "platform", "feature"]);

export interface AnalyticsEvent { name: EventName; at: number; actor: string; props: Record<string, string> }

export function sanitizeProps(props: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!props || typeof props !== "object") return out;
  for (const [k, v] of Object.entries(props as Record<string, unknown>)) {
    if (ALLOWED_PROPS.has(k) && typeof v === "string" && /^[\w-]{1,40}$/.test(v)) out[k] = v;
  }
  return out;
}

export const FUNNEL: { step: EventName; label: string }[] = [
  { step: "visita", label: "Visitaram o app" },
  { step: "cadastro_verificado", label: "Fizeram cadastro verificado" },
  { step: "plus_visualizado", label: "Viram o Plus" },
  { step: "checkout_iniciado", label: "Iniciaram checkout" },
  { step: "pagamento_confirmado", label: "Pagamento confirmado" },
];

export class AnalyticsStore {
  private events: AnalyticsEvent[] = [];
  private firsts = new Set<string>();
  constructor(private clock: () => number = () => Date.now()) {}

  track(name: EventName, actor: string, props?: unknown, opts?: { once?: boolean }) {
    if (opts?.once) {
      const key = `${name}:${actor}`;
      if (this.firsts.has(key)) return false;
      this.firsts.add(key);
    }
    this.events.push({ name, actor, at: this.clock(), props: sanitizeProps(props) });
    return true;
  }

  inPeriod(from: number, to: number) { return this.events.filter((e) => e.at >= from && e.at < to); }

  /** Atores distintos por etapa. Taxa = etapa ÷ etapa anterior (denominador explícito). */
  funnel(from: number, to: number) {
    const ev = this.inPeriod(from, to);
    let prev: number | null = null;
    return FUNNEL.map(({ step, label }) => {
      const count = new Set(ev.filter((e) => e.name === step).map((e) => e.actor)).size;
      const row = { step, label, count, denominator: prev, rate: prev ? count / prev : null };
      prev = count;
      return row;
    });
  }

  counts(from: number, to: number): Record<string, number> {
    const out: Record<string, number> = {};
    for (const e of this.inPeriod(from, to)) out[e.name] = (out[e.name] ?? 0) + 1;
    return out;
  }

  activeUsers(from: number, to: number) {
    return new Set(this.inPeriod(from, to).filter((e) => e.actor.startsWith("u:")).map((e) => e.actor)).size;
  }
}
