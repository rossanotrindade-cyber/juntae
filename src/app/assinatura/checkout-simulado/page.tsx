import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { appEnv } from "@/server/auth/otp-adapter";
import { PageHeader } from "@/components/PageHeader";
import { DemoBanner } from "@/components/DemoBadge";
import { SimulatedCheckout } from "./SimulatedCheckout";

export const metadata: Metadata = { title: "Pagamento simulado", robots: { index: false } };
export const dynamic = "force-dynamic";

/** Página do PROVEDOR SIMULADO (só fora de produção). Não coleta dados de cartão. */
export default function SimulatedCheckoutPage() {
  if (appEnv() === "production") notFound();
  return (
    <div className="page" style={{ maxWidth: 640 }}>
      <PageHeader title="Pagamento simulado" subtitle="Simula a página do provedor de pagamento para testar a assinatura." />
      <DemoBanner>Ambiente de desenvolvimento: nenhum pagamento real e nenhum dado de cartão é pedido.</DemoBanner>
      <Suspense><SimulatedCheckout /></Suspense>
    </div>
  );
}
