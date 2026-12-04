import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/PageHeader";
import { LEGAL_VERSIONS } from "@/server/auth/policy";
import { SignInFlow } from "./SignInFlow";

export const metadata: Metadata = { title: "Entrar ou criar conta" };

export default function SignInPage() {
  return (
    <div className="page" style={{ maxWidth: 520 }}>
      <PageHeader title="Entrar ou criar conta" subtitle="Usamos seu WhatsApp para confirmar que o número é seu. O código só é pedido no primeiro acesso de cada aparelho." />
      <Suspense>
        <SignInFlow termsVersion={LEGAL_VERSIONS.terms} privacyVersion={LEGAL_VERSIONS.privacy} />
      </Suspense>
    </div>
  );
}
