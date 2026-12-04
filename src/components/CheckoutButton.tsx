"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { postJson } from "@/lib/api";

/** Inicia o checkout ligado à conta. O Plus só é liberado depois da confirmação do provedor (webhook). */
export function CheckoutButton({ billing, label, mode }: { billing: "monthly" | "annual"; label: string; mode: "real" | "simulado" | "indisponivel" }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  if (mode === "indisponivel") {
    return (
      <>
        <button type="button" className="btn btn--primary" aria-disabled="true" aria-describedby={`co-off-${billing}`}>{label}</button>
        <p id={`co-off-${billing}`} className="small muted" style={{ margin: 0 }}>Assinatura indisponível no momento.</p>
      </>
    );
  }
  async function go() {
    setBusy(true); setMsg(null);
    const { status, data } = await postJson<{ url?: string; message?: string }>("/api/assinatura/checkout", { billing });
    setBusy(false);
    if (status === 401) router.push(`/entrar?proximo=${encodeURIComponent("/planos")}`);
    else if (status === 201 && data.url) router.push(data.url);
    else setMsg(data.message ?? "Não foi possível iniciar a assinatura");
  }
  return (
    <>
      <button type="button" className="btn btn--primary" disabled={busy} onClick={() => void go()}>{busy ? "Abrindo…" : label}</button>
      {mode === "simulado" && <p className="small muted" style={{ margin: 0 }}>Pagamento simulado neste ambiente de desenvolvimento. Nenhuma cobrança é feita.</p>}
      {msg && <p className="small" role="alert" style={{ margin: 0, color: "var(--c-danger)" }}>{msg}</p>}
    </>
  );
}
