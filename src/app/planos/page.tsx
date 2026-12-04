import type { Metadata } from "next";
import { FEATURE_MATRIX, PLUS_PRICES, annualSavingsRatio } from "@/domain/plans";
import { formatBRL } from "@/domain/format";
import { isEnabled } from "@/domain/feature-flags";
import { PageHeader } from "@/components/PageHeader";

export const metadata: Metadata = { title: "Planos" };

export default function PlansPage() {
  const checkout = isEnabled("realCheckout");
  const savings = Math.round(annualSavingsRatio() * 100);
  return (
    <div className="page">
      <PageHeader title="Planos" subtitle="O Free é gratuito e não exige assinatura. O Plus amplia limites e libera ferramentas de organização e análise." />

      <div className="card-grid">
        <article className="card stack" aria-labelledby="p-free">
          <h2 id="p-free" style={{ margin: 0 }}>Free</h2>
          <p className="price" style={{ margin: 0 }}>{formatBRL(0)}</p>
          <p className="muted small" style={{ margin: 0 }}>Sem assinatura</p>
        </article>
        <article className="card stack" aria-labelledby="p-monthly">
          <h2 id="p-monthly" style={{ margin: 0 }}>{PLUS_PRICES.monthly.label}</h2>
          <p className="price" style={{ margin: 0 }}>{formatBRL(PLUS_PRICES.monthly.amount)}</p>
          <p className="muted small" style={{ margin: 0 }}>{PLUS_PRICES.monthly.period}</p>
          <CheckoutButton enabled={checkout} label="Assinar mensal" />
        </article>
        <article className="card stack" aria-labelledby="p-annual" style={{ borderColor: "var(--c-accent)", borderWidth: 2 }}>
          <div className="card__head" style={{ marginBottom: 0 }}>
            <h2 id="p-annual" style={{ margin: 0 }}>{PLUS_PRICES.annual.label}</h2>
            <span className="badge badge--plus">Economize cerca de {savings}%</span>
          </div>
          <p className="price" style={{ margin: 0 }}>{formatBRL(PLUS_PRICES.annual.amount)}</p>
          <p className="muted small" style={{ margin: 0 }}>
            {PLUS_PRICES.annual.period} · equivale a {formatBRL(PLUS_PRICES.annual.monthlyEquivalent)}/mês
          </p>
          <p className="small" style={{ margin: 0 }}>Mesma cota do mensal: 30 leituras por mês (não acumula 360 de uma vez).</p>
          <CheckoutButton enabled={checkout} label="Assinar anual" />
        </article>
      </div>

      <section className="card" aria-labelledby="comparativo">
        <h2 id="comparativo">O que cada plano inclui</h2>
        <div className="table-wrap" tabIndex={0} role="region" aria-label="Tabela com rolagem horizontal">
          <table className="table">
            <thead><tr><th scope="col">Recurso</th><th scope="col">Free</th><th scope="col">Plus</th></tr></thead>
            <tbody>
              {FEATURE_MATRIX.map((r) => (
                <tr key={r.feature}><td>{r.feature}</td><td>{r.free}</td><td>{r.plus}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <p className="small muted">
        Ao cancelar, o acesso Plus continua até o fim do período pago. Se voltar ao Free, seus jogos são preservados: você pode consultar, conferir, excluir e exportar seus dados, mas não incluir novos acima de 5.
      </p>
    </div>
  );
}

function CheckoutButton({ enabled, label }: { enabled: boolean; label: string }) {
  if (enabled) return <button type="button" className="btn btn--primary">{label}</button>;
  return (
    <>
      <button type="button" className="btn btn--primary" aria-disabled="true" aria-describedby="checkout-off">{label}</button>
      <p id="checkout-off" className="small muted" style={{ margin: 0 }}>Assinatura indisponível neste ambiente de desenvolvimento.</p>
    </>
  );
}
