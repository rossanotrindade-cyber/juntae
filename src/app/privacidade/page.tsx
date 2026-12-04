import Link from "next/link";
import type { Metadata } from "next";
import { PageHeader } from "@/components/PageHeader";

export const metadata: Metadata = { title: "Privacidade" };

export default function PrivacyPage() {
  return (
    <div className="page">
      <PageHeader title="Privacidade e dados pessoais" subtitle="Rascunho de desenvolvimento. O texto definitivo depende de revisão jurídica." />
      <article className="card stack">
        <h2 style={{ margin: 0 }}>O que coletamos</h2>
        <p style={{ margin: 0 }}>Para explorar resultados, nada. Para salvar jogos, usar o scanner, o chat ou assinar: nome, número de WhatsApp verificado, declaração de maioridade e aceite dos termos. Não pedimos CPF.</p>
        <h2 style={{ margin: 0 }}>Seus direitos (LGPD)</h2>
        <p style={{ margin: 0 }}>Você pode acessar, corrigir, exportar e excluir seus dados em <Link href="/perfil/conta">Conta e dados pessoais</Link>. Mensagens promocionais só com consentimento separado e opcional.</p>
        <h2 style={{ margin: 0 }}>Comprovantes</h2>
        <p style={{ margin: 0 }}>Imagens de comprovantes são usadas apenas durante a leitura e apagadas em seguida.</p>
        <h2 style={{ margin: 0 }}>Jogos no plano Free</h2>
        <p style={{ margin: 0 }}>Ficam guardados neste aparelho. Se você limpar os dados do navegador ou trocar de aparelho, eles podem ser perdidos.</p>
      </article>
    </div>
  );
}
