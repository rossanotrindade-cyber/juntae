import type { Metadata } from "next";
import { PLAN_LIMITS } from "@/domain/plans";
import { PageHeader } from "@/components/PageHeader";
import { DemoBanner } from "@/components/DemoBadge";
import { Scanner } from "./Scanner";
import { contestOptions, modalityNames } from "../contest-options";

export const metadata: Metadata = { title: "Ler comprovante" };

export const revalidate = 300;

export default async function ScannerPage() {
  return (
    <div className="page" style={{ maxWidth: 760 }}>
      <PageHeader title="Ler comprovante" subtitle="Use a câmera ou escolha uma imagem da galeria, inclusive as salvas do WhatsApp." />
      <DemoBanner>Leitura SIMULADA nesta fase: os números vêm de um leitor de teste, não da sua imagem. Sempre revise antes de salvar.</DemoBanner>
      <Scanner contests={await contestOptions(true)} names={modalityNames()} />
      <p className="small muted" style={{ margin: 0 }}>
        Limites mensais: Free {PLAN_LIMITS.free.scansPerMonth} leituras · Plus {PLAN_LIMITS.plus.scansPerMonth} leituras (mensal e anual), sem acúmulo. Números ilegíveis nunca são completados automaticamente.
      </p>
    </div>
  );
}
