import type { Metadata } from "next";
import { PageHeader } from "@/components/PageHeader";
import { AccountSettings } from "./AccountSettings";

export const metadata: Metadata = { title: "Conta e dados pessoais" };

export default function AccountPage() {
  return (
    <div className="page" style={{ maxWidth: 640 }}>
      <PageHeader title="Conta e dados pessoais" subtitle="Veja, corrija, baixe ou exclua seus dados. Seus direitos pela LGPD." />
      <AccountSettings />
    </div>
  );
}
