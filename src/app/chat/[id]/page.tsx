import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/PageHeader";
import { StateView } from "@/components/StateView";

export const metadata: Metadata = { title: "Atendimento" };

/** Chat só para cadastro verificado (§11). Sem auth na Fase A: sempre mostra o bloqueio. */
export default function ChatPage() {
  return (
    <div className="page">
      <PageHeader title="Atendimento" />
      <div className="card">
        <StateView
          kind="empty"
          title="Cadastro necessário"
          text="Para conversar com um atendente, é preciso ter cadastro com WhatsApp verificado. O cadastro chega na Fase B."
          action={<Link href="/bolao" className="btn btn--outline">Voltar ao Bolão</Link>}
        />
      </div>
    </div>
  );
}
