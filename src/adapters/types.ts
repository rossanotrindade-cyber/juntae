/**
 * Contratos tipados dos adaptadores externos. Fase A: somente interfaces + mocks explícitos.
 * Implementações reais só após os gates do superprompt (§14) e consulta à documentação oficial vigente.
 * Não existem endpoints de terceiros fictícios neste repositório.
 */
import type { Contest } from "@/fixtures/contests";
import type { ModalityId } from "@/domain/modalities";

export interface ResultsSource {
  readonly kind: "fixture-demo" | "official";
  latest(modality: ModalityId): Promise<Contest>;
  history(modality: ModalityId, opts?: { limit?: number }): Promise<Contest[]>;
}

export interface OcrAdapter {
  readonly kind: "mock" | "google-vision" | "tesseract";
  /** Retorna leitura com confiança; NUNCA completa dígitos ausentes. */
  read(input: { bytes: Uint8Array; mime: string; idempotencyKey: string }): Promise<{
    modality?: ModalityId; entries: string[][]; confidence: number; warnings: string[];
  }>;
}

export interface OtpAdapter {
  readonly kind: "mock" | "twilio-verify";
  start(phoneE164: string): Promise<{ status: "sent" | "rate-limited" }>;
  check(phoneE164: string, code: string): Promise<{ status: "approved" | "denied" | "expired" }>;
}

export interface PaymentsAdapter {
  readonly kind: "mock" | "perfectpay";
  /** Apenas inicia checkout; NUNCA ativa o Plus. Ativação só via webhook verificado. */
  createCheckout(input: { userId: string; billing: "monthly" | "annual" }): Promise<{ url: string }>;
}

export interface PushAdapter {
  readonly kind: "mock" | "web-push";
  notify(input: { userId: string; title: string; body: string; dedupeKey: string }): Promise<void>;
}
