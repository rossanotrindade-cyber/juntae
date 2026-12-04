/** FIXTURES FICTÍCIAS de Bolão do Dia — somente vitrine informativa. Sem preço de cota, sem checkout. */
import type { ModalityId } from "@/domain/modalities";

export interface PoolFixture {
  id: string;
  modality: ModalityId;
  title: string;
  contestNumber: number;
  drawDate: string;
  /** Disponibilidade indicativa, não reserva nem garante participação. */
  availability: "disponivel" | "ultimas" | "esgotado";
  description: string;
  demo: true;
}

export const POOLS: PoolFixture[] = [
  { id: "demo-ms-1", modality: "mega-sena", title: "Bolão Mega-Sena (demonstração)", contestNumber: 1031, drawDate: "2026-12-05", availability: "disponivel", description: "Exemplo fictício de bolão administrado. O atendimento humano explica as regras e condições.", demo: true },
  { id: "demo-lf-1", modality: "lotofacil", title: "Bolão Lotofácil (demonstração)", contestNumber: 2031, drawDate: "2026-12-04", availability: "ultimas", description: "Exemplo fictício. Disponibilidade apenas indicativa.", demo: true },
  { id: "demo-qn-1", modality: "quina", title: "Bolão Quina (demonstração)", contestNumber: 3031, drawDate: "2026-12-04", availability: "esgotado", description: "Exemplo fictício de bolão encerrado.", demo: true },
];

export const OPERATING_HOURS = [
  { days: "Segunda a sexta", hours: "09:00 às 19:00" },
  { days: "Sábado", hours: "09:00 às 14:00" },
  { days: "Domingo e feriados", hours: "Sem atendimento" },
] as const;

export function getPool(id: string) {
  return POOLS.find((p) => p.id === id);
}
