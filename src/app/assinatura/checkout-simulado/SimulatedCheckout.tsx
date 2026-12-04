"use client";

import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { postJson } from "@/lib/api";

/**
 * O provedor simulado envia um webhook assinado ao nosso servidor. O botão "Voltar à loja" não ativa
 * nada: o status mostrado depois vem só do servidor.
 */
export function SimulatedCheckout() {
  const ref = useSearchParams().get("ref") ?? "";
  const [result, setResult] = useState<string | null>(null);
  async function send(type: string) {
    const { status, data } = await postJson<{ outcome?: string; status?: string; error?: string }>("/api/dev/webhook", { ref, type });
    setResult(status === 200 ? `Evento enviado ao servidor: ${data.outcome}${data.status ? ` (assinatura: ${data.status})` : ""}.` : `Recusado: ${data.error}`);
  }
  return (
    <div className="card stack">
      <p style={{ margin: 0 }}>Pedido <code>{ref || "—"}</code></p>
      <div className="row">
        <button type="button" className="btn btn--primary" onClick={() => void send("payment.approved")}>Simular pagamento aprovado</button>
        <button type="button" className="btn btn--outline" onClick={() => void send("payment.failed")}>Simular falha no pagamento</button>
      </div>
      {result && <p role="status" className="small" style={{ margin: 0 }}>{result}</p>}
      <Link href="/assinatura/status?retorno=1" className="btn btn--ghost">Voltar ao Juntaê</Link>
    </div>
  );
}
