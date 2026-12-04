import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ADMIN_MODULES } from "@/domain/navigation";
import { MODULE_PERMISSION, ROLE_LABEL } from "@/server/admin/staff";
import { allowedModules } from "@/server/admin/modules";
import { staffPageGuard } from "@/server/admin/page-guard";
import { PageHeader } from "@/components/PageHeader";
import { DemoBanner } from "@/components/DemoBadge";
import { AdminModule } from "../AdminModule";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Administração", robots: { index: false } };

/** Os 10 módulos aprovados (§11). Sessão e papel conferidos no servidor; cada ação também na API. */
export default async function AdminModulePage({ params }: { params: Promise<{ modulo: string }> }) {
  const { modulo } = await params;
  const mod = ADMIN_MODULES.find((m) => m.slug === modulo);
  if (!mod) notFound();
  const staff = await staffPageGuard(MODULE_PERMISSION[mod.slug]);
  const allowed = new Set(allowedModules(staff.role));
  return (
    <div className="page">
      <PageHeader title={`Admin · ${mod.name}`} subtitle={`${staff.name} · ${ROLE_LABEL[staff.role]}`} />
      <DemoBanner>Ambiente de desenvolvimento: dados fictícios e integrações simuladas.</DemoBanner>
      <nav aria-label="Módulos da administração" className="chips chips--wrap">
        {ADMIN_MODULES.filter((m) => allowed.has(m.slug)).map((m) => (
          <Link key={m.slug} href={`/admin/${m.slug}`} className="chip" aria-current={m.slug === mod.slug ? "true" : undefined}>{m.name}</Link>
        ))}
      </nav>
      <AdminModule modulo={mod.slug} />
    </div>
  );
}
