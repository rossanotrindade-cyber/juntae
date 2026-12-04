/**
 * Adaptadores de entrega de código. Fase B: só o MOCK explícito.
 * Twilio Verify (canal WhatsApp) é o recomendado, sujeito a teste e aprovação de política (gate).
 * O código nunca é registrado em log.
 */
export interface OtpDelivery {
  readonly kind: "mock" | "twilio-verify";
  /** Envia o código. O mock guarda o último código por telefone apenas para exibição em dev. */
  send(phoneE164: string, code: string): Promise<void>;
}

export function appEnv(): "development" | "staging" | "production" {
  const v = process.env.NEXT_PUBLIC_APP_ENV;
  return v === "production" || v === "staging" ? v : "development";
}

export function otpProviderKind(): "mock" | "twilio-verify" {
  return process.env.OTP_PROVIDER === "twilio-verify" ? "twilio-verify" : "mock";
}

/** O código só pode aparecer na tela quando o provedor é o mock E o ambiente não é produção. */
export function exposeDevCode(): boolean {
  return otpProviderKind() === "mock" && appEnv() !== "production";
}

export class MockOtpDelivery implements OtpDelivery {
  readonly kind = "mock" as const;
  readonly outbox = new Map<string, string>();
  async send(phoneE164: string, code: string) {
    if (appEnv() === "production") throw new Error("OTP mock não pode ser usado em produção");
    this.outbox.set(phoneE164, code);
  }
}
