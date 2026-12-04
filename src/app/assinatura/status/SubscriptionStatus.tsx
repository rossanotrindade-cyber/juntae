"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { postJson } from "@/lib/api";
import { formatDateTimeBR } from "@/domain/format";
import { StateView } from "@/components/StateView";

type Status = { plan: "free" | "plus"; checkoutMode: string; subscription: null | { ref: string; product: string; status: string; statusLabel: string; periodEnd: string | null; needsReview: boolean } };

export function SubscriptionStatus() {
  const returned = useSearchParams().get("retorno") === "1";
  const [s, setS] = useState<Status | null | "guest">(null);
  const [msg, setMsg] = useState<string | null>(null);
  const load = useCallback(async () => {
    const res = await fetch("/api/assinatura", { credentials: "same-origin" });
    setS(res.status === 401 ? "guest" : ((await res.json()) as Status));
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function sim(body: Record<string, unknown>) {
    const { status, data } = await postJson<{ outcome?: string; error?: string }>("/api/dev/webhook", body);
    setMsg(status === 200 ? `Evento processado: ${data.outcome}.` : `Evento recusado: ${data.error}.`);
    await load();
  }

  if (s === null) return <div className="card"><StateView kind="loading" /></div>;
  if (s === "guest") return <div className="card"><StateView kind="empty" title="Entre para ver sua assinatura" action={<Link className="btn btn--primary" href="/entrar?proximo=/assinatura/status">Entrar</Link>} /></div>;
  const sub = s.subscription;
  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="card stack">
        <p style={{ margin: 0 }}><strong>Plano atual:</strong> <span data-testid="current-plan">{s.plan === "plus" ? "Plus" : "Free"}</span></p>
        {sub ? (
          <>
            <p style={{ margin: 0 }}><strong>Assinatura:</strong> <span data-testid="sub-status">{sub.statusLabel}</span> · {sub.product === "juntae-plus-anual" ? "Plus anual" : "Plus mensal"}</p>
            {sub.periodEnd && <p className="small" style={{ margin: 0 }}>Período pago até {formatDateTimeBR(sub.periodEnd)}.</p>}
            {sub.needsReview && <p className="small" role="note" style={{ margin: 0 }}>Este caso está em revisão pela equipe.</p>}
          </>
        ) : returned ? (
          <p className="demo-banner" role="status" style={{ margin: 0 }}>Ainda não recebemos a confirmação do pagamento. Assim que o provedor confirmar, o Plus é liberado automaticamente.</p>
        ) : <p className="small muted" style={{ margin: 0 }}>Você não tem assinatura.</p>}
        <p className="muted small" style={{ margin: 0 }}>
          O Plus é liberado somente quando a confirmação do provedor chega ao nosso servidor. Voltar do checkout não ativa o plano sozinho. Ao cancelar, o acesso continua até o fim do período pago.
        </p>
        <Link href="/planos" className="btn btn--outline">Ver planos</Link>
      </div>
      {s.checkoutMode === "simulado" && sub && (
        <section className="card stack" aria-labelledby="sim">
          <h2 id="sim" style={{ margin: 0 }}>Simulador do provedor (desenvolvimento)</h2>
          <div className="row">
            <button type="button" className="btn btn--outline" onClick={() => void sim({ type: "subscription.renewed" })}>Renovação</button>
            <button type="button" className="btn btn--outline" onClick={() => void sim({ type: "subscription.canceled" })}>Cancelamento</button>
            <button type="button" className="btn btn--outline" onClick={() => void sim({ type: "payment.refunded" })}>Reembolso</button>
            <button type="button" className="btn btn--outline" onClick={() => void sim({ type: "payment.chargeback" })}>Chargeback</button>
            <button type="button" className="btn btn--ghost" onClick={() => void sim({ replay: true })}>Reenviar último evento</button>
          </div>
          {msg && <p role="status" className="small" style={{ margin: 0 }}>{msg}</p>}
        </section>
      )}
    </div>
  );
}
