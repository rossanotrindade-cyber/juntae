import type { PoolFixture } from "@/fixtures/pools";

const MAP: Record<PoolFixture["availability"], { cls: string; label: string }> = {
  disponivel: { cls: "badge--ok", label: "Disponível (indicativo)" },
  ultimas: { cls: "badge--provisional", label: "Poucas vagas (indicativo)" },
  esgotado: { cls: "badge--off", label: "Encerrado" },
};

export function AvailabilityBadge({ value }: { value: PoolFixture["availability"] }) {
  const m = MAP[value];
  return <span className={`badge ${m.cls}`}>{m.label}</span>;
}
