import type { Metadata } from "next";
import { staffPageGuard } from "@/server/admin/page-guard";
import { PageHeader } from "@/components/PageHeader";
import { MfaPanel } from "./MfaPanel";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Segurança da equipe", robots: { index: false } };

/** Segundo fator obrigatório para a equipe. Única página do admin acessível antes de confirmar o código. */
export default async function StaffSecurityPage() {
  const staff = await staffPageGuard(undefined, { skipMfa: true });
  return (
    <div className="page" style={{ maxWidth: 560 }}>
      <PageHeader title="Segurança da equipe" subtitle={staff.name} />
      <MfaPanel />
    </div>
  );
}
