import type { Metadata } from "next";
import Link from "next/link";
import { StateView } from "@/components/StateView";
import { PageHeader } from "@/components/PageHeader";

export const metadata: Metadata = { title: "Sem conexão" };

/** Página de fallback servida pelo service worker quando não há rede nem cache da rota. */
export default function OfflinePage() {
  return (
    <div className="page">
      <PageHeader title="Sem conexão" />
      <div className="card">
        <StateView kind="offline" title="Você está sem conexão" text="Esta página ainda não foi salva no aparelho. Os resultados já visitados continuam disponíveis com a data da última atualização." action={<Link href="/" className="btn btn--outline">Ir para o início</Link>} />
      </div>
    </div>
  );
}
