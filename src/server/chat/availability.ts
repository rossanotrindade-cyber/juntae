import { isEnabled } from "@/domain/feature-flags";
import { appEnv } from "@/server/auth/otp-adapter";
import { settingsStore } from "@/server/context";
import { supportAvailability } from "@/server/admin/settings";

/**
 * Atendimento: real só com a flag comercial (gate jurídico). Em desenvolvimento/staging funciona em modo
 * SIMULADO para testar fila, atribuição e transferências. Em produção sem a flag: desligado.
 */
export function chatMode(): "real" | "simulado" | "desligado" {
  if (!settingsStore().settings.adjustable.supportChat) return "desligado";
  if (isEnabled("bolaoCommercial")) return "real";
  return appEnv() === "production" ? "desligado" : "simulado";
}

export function hoursNow(now = new Date()) {
  return supportAvailability(settingsStore().settings.operatingHours, now);
}
