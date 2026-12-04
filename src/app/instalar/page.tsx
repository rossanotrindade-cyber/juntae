import type { Metadata } from "next";
import { PageHeader } from "@/components/PageHeader";
import { InstallGuide } from "@/components/InstallGuide";

export const metadata: Metadata = { title: "Instalar o app" };

export default function InstallPage() {
  return (
    <div className="page">
      <PageHeader title="Instalar o Juntaê" subtitle="Adicione à tela inicial para abrir como um app. Não ocupa espaço de loja nem pede cadastro." />
      <InstallGuide />
    </div>
  );
}
