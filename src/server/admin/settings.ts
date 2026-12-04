/**
 * Configurações gerais (módulo 9). Flags que dependem de autorização externa ficam TRAVADAS: nem o
 * admin liga pelo painel; mudam só com o gate cumprido e deploy. As demais são ajustáveis e auditadas.
 */
import { FEATURE_FLAGS, type FeatureFlag } from "@/domain/feature-flags";

export const GATED_FLAGS: FeatureFlag[] = ["bolaoCommercial", "realCheckout", "realOtp", "realOcr", "realResults", "phase2"];

export interface OperatingWindow { weekday: number; open: string; close: string } // 0 = domingo, horário de Brasília

export interface Settings {
  adjustable: { resultNotifications: boolean; supportChat: boolean };
  operatingHours: OperatingWindow[];
  texts: { outOfHours: string; supportGreeting: string };
}

export const DEFAULT_HOURS: OperatingWindow[] = [
  ...[1, 2, 3, 4, 5].map((weekday) => ({ weekday, open: "09:00", close: "19:00" })),
  { weekday: 6, open: "09:00", close: "14:00" },
];

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export class SettingsStore {
  settings: Settings = {
    adjustable: { resultNotifications: true, supportChat: true },
    operatingHours: DEFAULT_HOURS,
    texts: {
      outOfHours: "Estamos fora do horário de atendimento. Sua mensagem fica na fila e responderemos assim que possível.",
      supportGreeting: "Olá! Um atendente vai responder em breve. Este atendimento tira dúvidas; nenhuma cota é vendida pelo app.",
    },
  };

  flags() {
    return Object.entries(FEATURE_FLAGS).map(([key, value]) => ({ key, value, locked: GATED_FLAGS.includes(key as FeatureFlag) }));
  }

  update(patch: Partial<Settings>): { ok: true } | { ok: false; error: string } {
    if (patch.operatingHours) {
      const bad = patch.operatingHours.find((w) => !Number.isInteger(w.weekday) || w.weekday < 0 || w.weekday > 6 || !TIME.test(w.open) || !TIME.test(w.close) || w.open >= w.close);
      if (bad) return { ok: false, error: "Horário inválido (use HH:MM e abertura antes do fechamento)" };
    }
    if (patch.texts && Object.values(patch.texts).some((t) => typeof t !== "string" || t.length > 400)) return { ok: false, error: "Textos de até 400 caracteres" };
    this.settings = {
      adjustable: { ...this.settings.adjustable, ...(patch.adjustable ?? {}) },
      operatingHours: patch.operatingHours ?? this.settings.operatingHours,
      texts: { ...this.settings.texts, ...(patch.texts ?? {}) },
    };
    return { ok: true };
  }
}

/** Horário civil de Brasília. */
export function saoPauloParts(now: Date) {
  const p = new Intl.DateTimeFormat("en-US", { timeZone: "America/Sao_Paulo", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(now);
  const get = (t: string) => p.find((x) => x.type === t)!.value;
  return { weekday: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(get("weekday")), time: `${get("hour")}:${get("minute")}` };
}

const DAY = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

/** Aberto agora? Se não, previsão textual do próximo horário (sem prometer prazo de resposta). */
export function supportAvailability(hours: OperatingWindow[], now: Date): { open: boolean; next: string | null } {
  const { weekday, time } = saoPauloParts(now);
  if (hours.some((w) => w.weekday === weekday && time >= w.open && time < w.close)) return { open: true, next: null };
  for (let d = 0; d < 8; d++) {
    const wd = (weekday + d) % 7;
    const w = hours.filter((h) => h.weekday === wd && (d > 0 || h.open > time)).sort((a, b) => a.open.localeCompare(b.open))[0];
    if (w) return { open: false, next: `${d === 0 ? "hoje" : d === 1 ? "amanhã" : DAY[wd]} às ${w.open}` };
  }
  return { open: false, next: null };
}
