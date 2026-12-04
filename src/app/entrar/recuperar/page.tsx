import type { Metadata } from "next";
import { PageHeader } from "@/components/PageHeader";
import { RecoveryFlow } from "./RecoveryFlow";

export const metadata: Metadata = { title: "Recuperar acesso" };

export default function RecoveryPage() {
  return (
    <div className="page" style={{ maxWidth: 520 }}>
      <PageHeader title="Perdi o acesso ao meu número" subtitle="Se você ainda usa o mesmo WhatsApp, não precisa disto: basta entrar com o código em qualquer aparelho." />
      <RecoveryFlow />
    </div>
  );
}
