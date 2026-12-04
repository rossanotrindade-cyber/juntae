import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/PageHeader";
import { Preferences } from "@/components/Preferences";
import { Icon } from "@/components/Icon";
import { AccountCard } from "@/components/AccountCard";
import { UsageCard } from "@/components/UsageCard";
import { NotificationsCard } from "@/components/NotificationsCard";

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

      <UsageCard />
      <NotificationsCard />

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
