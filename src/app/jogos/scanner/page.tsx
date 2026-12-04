import type { Metadata } from "next";
import { PLAN_LIMITS } from "@/domain/plans";
import { PageHeader } from "@/components/PageHeader";
import { StateView } from "@/components/StateView";

export const metadata: Metadata = { title: "Ler comprovante" };

export default function ScannerPage() {
  return (
    <div className="page">
      <PageHeader title="Ler comprovante" subtitle="Use a câmera ou escolha uma imagem da galeria, inclusive as salvas do WhatsApp." />
      <div className="card stack">
        <StateView kind="empty" title="Leitura ainda indisponível" text="O scanner usa leitura simulada na Fase C e leitura real só depois dos testes com comprovantes autorizados." />
        <p className="small muted" style={{ margin: 0 }}>
          Limites mensais: Free {PLAN_LIMITS.free.scansPerMonth} leituras · Plus {PLAN_LIMITS.plus.scansPerMonth} leituras (mensal e anual). Você sempre revisa números, modalidade e concursos antes de salvar. Números ilegíveis nunca são completados automaticamente.
        </p>
      </div>
    </div>
  );
}
