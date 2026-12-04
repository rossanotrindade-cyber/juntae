import type { Metadata } from "next";
import { PageHeader } from "@/components/PageHeader";
import { StateView } from "@/components/StateView";

export const metadata: Metadata = { title: "Cadastrar jogo" };

export default function NewGamePage() {
  return (
    <div className="page">
      <PageHeader title="Cadastrar jogo" subtitle="Escolha a modalidade, marque os números e informe os concursos (inclusive Teimosinha)." />
      <div className="card">
        <StateView kind="empty" title="Cadastro em construção" text="Validação por modalidade chega na Fase B e o salvamento (aparelho/nuvem) na Fase C. Salvar exigirá cadastro verificado." />
      </div>
    </div>
  );
}
