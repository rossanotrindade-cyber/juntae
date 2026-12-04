import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/PageHeader";

export const metadata: Metadata = { title: "Status da assinatura" };

/** O Plus só é ativado por webhook verificado do provedor — nunca por esta página ou por redirect (§10). */
export default function SubscriptionStatusPage() {
  return (
    <div className="page">
      <PageHeader title="Status da assinatura" />
      <div className="card stack">
        <p style={{ margin: 0 }}><strong>Plano atual:</strong> Free</p>
        <p className="muted small" style={{ margin: 0 }}>
          Depois de um pagamento, o Plus é liberado somente quando a confirmação do provedor chega ao nosso servidor. Voltar do checkout não ativa o plano sozinho.
        </p>
        <Link href="/planos" className="btn btn--outline">Ver planos</Link>
      </div>
    </div>
  );
}
