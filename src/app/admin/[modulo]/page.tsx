import { notFound } from "next/navigation";
import { ADMIN_MODULES } from "@/domain/navigation";
import { PageHeader } from "@/components/PageHeader";
import { StateView } from "@/components/StateView";

/**
 * Estrutura dos 10 módulos aprovados (§11). Inacessível na Fase A: src/proxy.ts responde 403
 * antes desta página renderizar. Implementação e verificação de papéis: Fase D.
 */
export default async function AdminModulePage({ params }: { params: Promise<{ modulo: string }> }) {
  const { modulo } = await params;
  const mod = ADMIN_MODULES.find((m) => m.slug === modulo);
  if (!mod) notFound();
  return (
    <div className="page">
      <PageHeader title={`Admin · ${mod.name}`} />
      <StateView kind="empty" title="Módulo em construção" text="Disponível na Fase D, com papéis validados no servidor." />
    </div>
  );
}
