"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { PLAN_LIMITS } from "@/domain/plans";
import { postJson } from "@/lib/api";

type Usage = { plan: "free" | "plus"; period: string; scans: { used: number; limit: number }; games: { count: number; limit: number | null }; devPlanToggle: boolean };

/** Plano e uso do mês, calculados no servidor. Inclui a alternância de plano só em desenvolvimento. */
export function UsageCard() {
  const [usage, setUsage] = useState<Usage | null | "guest">(null);

  async function load() {
    const res = await fetch("/api/uso", { credentials: "same-origin" });
    setUsage(res.status === 401 ? "guest" : res.ok ? ((await res.json()) as Usage) : "guest");
  }
  useEffect(() => { void load(); }, []);

  async function toggle(plan: "free" | "plus") {
    await postJson("/api/dev/plano", { plan });
    await load();
  }

  const u = usage && usage !== "guest" ? usage : null;
  const plan = u?.plan ?? "free";
  return (
    <section className="card stack" aria-labelledby="plano" aria-busy={usage === null || undefined}>
      <div className="card__head" style={{ marginBottom: 0 }}>
        <h2 id="plano" style={{ margin: 0 }}>Seu plano</h2>
        <span className={`badge ${plan === "plus" ? "badge--plus" : "badge--off"}`} data-testid="plan-badge">{plan === "plus" ? "Plus" : "Free"}</span>
      </div>
      {usage === "guest" ? (
        <p className="muted small" style={{ margin: 0 }}>Entre para ver seu uso. Plano Free: {PLAN_LIMITS.free.manualGames} jogos e {PLAN_LIMITS.free.scansPerMonth} leituras por mês.</p>
      ) : u ? (
        <>
          <p className="muted small" style={{ margin: 0 }}>Uso em {u.period.split("-").reverse().join("/")}</p>
          <UsageBar label="Leituras de comprovante" used={u.scans.used} max={u.scans.limit} />
          {u.games.limit !== null ? <UsageBar label="Jogos cadastrados" used={u.games.count} max={u.games.limit} /> : <p className="small" style={{ margin: 0 }}>Jogos cadastrados: {u.games.count} (ilimitado no Plus)</p>}
        </>
      ) : <div className="skeleton" style={{ width: "70%" }} />}
      {plan === "free" && <Link href="/planos" className="btn btn--accent">Conhecer o Plus</Link>}
      {u?.devPlanToggle && (
        <div className="stack" style={{ gap: 6, borderTop: "1px dashed var(--c-border)", paddingTop: 10 }}>
          <span className="small muted">Ferramenta de desenvolvimento (não existe em produção, sem cobrança):</span>
          <button type="button" className="btn btn--outline" onClick={() => void toggle(plan === "plus" ? "free" : "plus")}>
            {plan === "plus" ? "Voltar para Free (teste)" : "Simular Plus (teste)"}
          </button>
        </div>
      )}
    </section>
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
        <span style={{ width: `${Math.min(100, (used / max) * 100)}%` }} />
      </div>
    </div>
  );
}
