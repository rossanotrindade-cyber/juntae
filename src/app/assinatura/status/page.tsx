import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/PageHeader";
import { SubscriptionStatus } from "./SubscriptionStatus";

export const metadata: Metadata = { title: "Status da assinatura" };

/** O Plus só é ativado por webhook verificado do provedor — nunca por esta página ou por redirect (§10). */
export default function SubscriptionStatusPage() {
  return (
    <div className="page" style={{ maxWidth: 760 }}>
      <PageHeader title="Status da assinatura" />
      <Suspense><SubscriptionStatus /></Suspense>
    </div>
  );
}
