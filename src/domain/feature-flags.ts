/**
 * Feature flags da Fase A. Valores fixos no código até existir a tabela feature_flags (Fase D).
 * Tudo que depende de autorização externa nasce DESLIGADO.
 */
export const FEATURE_FLAGS = {
  /** Módulo comercial do Bolão (atendimento real). Gate: autorização jurídica e fornecedores. */
  bolaoCommercial: false,
  /** Fechamentos/matrizes e widget de resultados. Fora desta entrega. */
  phase2: false,
  /** Checkout real Perfect Pay. Gate: autorização escrita do fornecedor. */
  realCheckout: false,
  /** OTP real via WhatsApp. Gate: aprovação de política do provedor. */
  realOtp: false,
  /** OCR real. Gate: testes com comprovantes reais autorizados. */
  realOcr: false,
  /** Ingestão real de resultados. Gate: permissão documentada de acesso à fonte. */
  realResults: false,
} as const;

export type FeatureFlag = keyof typeof FEATURE_FLAGS;

export function isEnabled(flag: FeatureFlag): boolean {
  return FEATURE_FLAGS[flag];
}
