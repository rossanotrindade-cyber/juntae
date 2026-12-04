import type { Metadata } from "next";
import Link from "next/link";
import { PLAN_LIMITS } from "@/domain/plans";
import { PageHeader } from "@/components/PageHeader";
import { Preferences } from "@/components/Preferences";
import { Icon } from "@/components/Icon";
import { AccountCard } from "@/components/AccountCard";

export const metadata: Metadata = { title: "Perfil" };

const LINKS = [
  { href: "/planos", label: "Planos e assinatura" },
  { href: "/assinatura/status", label: "Status da assinatura" },
  { href: "/jogos/premios", label: "Histórico de prêmios" },
  { href: "/instalar", label: "Ajuda e instalação do app" },
  { href: "/bolao", label: "Atendimento" },
  { href: "/privacidade", label: "Privacidade e dados pessoais" },
  { href: "/termos", label: "Termos de uso" },
];

export default function ProfilePage() {
  return (
    <div className="page">
      <PageHeader title="Perfil" />
      <AccountCard />

      <section className="card stack" aria-labelledby="plano">
        <div className="card__head" style={{ marginBottom: 0 }}>
          <h2 id="plano" style={{ margin: 0 }}>Seu plano</h2>
          <span className="badge badge--off">Free</span>
        </div>
        <p className="muted small" style={{ margin: 0 }}>Uso no mês (demonstração)</p>
        <UsageBar label="Leituras de comprovante" used={0} max={PLAN_LIMITS.free.scansPerMonth} />
        <UsageBar label="Jogos cadastrados" used={0} max={PLAN_LIMITS.free.manualGames} />
        <Link href="/planos" className="btn btn--accent">Conhecer o Plus</Link>
      </section>

      <section className="card" aria-labelledby="prefs">
        <h2 id="prefs">Aparência</h2>
        <Preferences />
      </section>

      <nav className="card" aria-label="Mais opções">
        <ul className="list">
          {LINKS.map((l) => (
            <li key={l.href}>
              <Link href={l.href} className="list-link"><span>{l.label}</span><Icon name="chevron" /></Link>
            </li>
          ))}
        </ul>
      </nav>
      <p className="small muted">Uso exclusivo para maiores de 18 anos. O Juntaê não é a Caixa e não vende apostas.</p>
    </div>
  );
}

function UsageBar({ label, used, max }: { label: string; used: number; max: number }) {
  return (
    <div className="stack" style={{ gap: 4 }}>
      <div className="row small" style={{ justifyContent: "space-between" }}>
        <span>{label}</span>
        <span className="muted">{used} de {max}</span>
      </div>
      <div className="bar" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={used}>
        <span style={{ width: `${(used / max) * 100}%` }} />
      </div>
    </div>
  );
}
