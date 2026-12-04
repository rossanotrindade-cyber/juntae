/**
 * Custos operacionais da plataforma (módulo 8): OCR, OTP, infraestrutura, push e serviços.
 * NÃO é controle financeiro do jogador. Valores unitários e orçamentos são FICTÍCIOS (demo) até os
 * contratos reais; o uso vem dos contadores do próprio app.
 */
export interface CostLine { service: string; unit: string; unitCost: number; usage: number; total: number; budget: number; alert: boolean; demo: true }

export const UNIT_COSTS = {
  ocr: { service: "Leitura de comprovantes (OCR)", unit: "leitura", unitCost: 0.0075, budget: 150 },
  otp: { service: "Códigos de verificação (OTP)", unit: "envio", unitCost: 0.25, budget: 300 },
  push: { service: "Notificações", unit: "envio", unitCost: 0, budget: 20 },
  infra: { service: "Infraestrutura (hospedagem e banco)", unit: "mês", unitCost: 250, budget: 400 },
} as const;

export function costReport(usage: { ocr: number; otp: number; push: number }, alertRatio = 0.8): CostLine[] {
  const line = (k: keyof typeof UNIT_COSTS, n: number): CostLine => {
    const u = UNIT_COSTS[k];
    const total = Math.round(u.unitCost * n * 100) / 100;
    return { service: u.service, unit: u.unit, unitCost: u.unitCost, usage: n, total, budget: u.budget, alert: total >= u.budget * alertRatio, demo: true };
  };
  return [line("ocr", usage.ocr), line("otp", usage.otp), line("push", usage.push), line("infra", 1)];
}
