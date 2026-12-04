"use client";

import { useState } from "react";
import Link from "next/link";
import { postJson } from "@/lib/api";

type Res = { error?: string; message?: string; masked?: string; devCode?: string };

/**
 * Pedido de recuperação: confirma o número NOVO por código e envia para análise da equipe.
 * Nada muda na conta até a equipe confirmar a identidade e aprovar.
 */
export function RecoveryFlow() {
  const [step, setStep] = useState<"form" | "code" | "done">("form");
  const [oldPhone, setOldPhone] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [masked, setMasked] = useState("");
  const [devCode, setDevCode] = useState<string | null>(null);
  const [result, setResult] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function send(body: unknown): Promise<Res | null> {
    setBusy(true); setError(null);
    try {
      const { status, data } = await postJson<Res>("/api/auth/recuperar", body);
      if (status !== 200) { setError(data.message ?? "Não foi possível continuar"); return null; }
      return data;
    } catch { setError("Sem conexão. Tente de novo."); return null; } finally { setBusy(false); }
  }

  return (
    <div className="card stack" style={{ gap: 16 }}>
      {error && <p className="demo-banner" role="alert" style={{ background: "var(--c-danger-bg)", color: "var(--c-danger)" }}>{error}</p>}
      {step === "form" && (
        <form className="stack" style={{ gap: 12 }} onSubmit={async (e) => {
          e.preventDefault();
          const r = await send({ step: "codigo", newPhone });
          if (r) { setMasked(r.masked ?? ""); setDevCode(r.devCode ?? null); setCode(""); setStep("code"); }
        }}>
          <div className="field">
            <label htmlFor="old-phone">Número antigo, cadastrado no Juntaê</label>
            <input id="old-phone" className="input" type="tel" inputMode="tel" placeholder="(11) 98765-4321" value={oldPhone} onChange={(e) => setOldPhone(e.target.value)} required />
          </div>
          <div className="field">
            <label htmlFor="rec-name">Nome usado no cadastro</label>
            <input id="rec-name" className="input" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} minLength={2} maxLength={80} required />
          </div>
          <div className="field">
            <label htmlFor="rec-new-phone">Número novo (com DDD)</label>
            <input id="rec-new-phone" className="input" type="tel" inputMode="tel" autoComplete="tel-national" placeholder="(11) 91234-5678" value={newPhone} onChange={(e) => setNewPhone(e.target.value)} required />
            <span className="small muted">Enviaremos um código para confirmar que o número novo é seu.</span>
          </div>
          <button className="btn btn--primary btn--block" disabled={busy}>{busy ? "Enviando…" : "Receber código no número novo"}</button>
        </form>
      )}
      {step === "code" && (
        <form className="stack" style={{ gap: 12 }} onSubmit={async (e) => {
          e.preventDefault();
          const r = await send({ step: "enviar", oldPhone, newPhone, name, code });
          if (r) { setResult(r.message ?? ""); setStep("done"); }
        }}>
          <p style={{ margin: 0 }}>Enviamos um código para <strong>{masked}</strong>.</p>
          {devCode && <p className="demo-banner" role="note" data-testid="dev-code">Ambiente de desenvolvimento: o envio por WhatsApp é simulado. Código: <strong>{devCode}</strong></p>}
          <div className="field">
            <label htmlFor="rec-code">Código de 6 dígitos</label>
            <input id="rec-code" className="input" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} required />
          </div>
          <button className="btn btn--primary btn--block" disabled={busy || code.length !== 6}>Enviar pedido</button>
          <button type="button" className="btn btn--ghost btn--block" onClick={() => setStep("form")}>Voltar</button>
        </form>
      )}
      {step === "done" && (
        <div className="stack" role="status">
          <p style={{ margin: 0 }}>{result}</p>
          <p className="small muted" style={{ margin: 0 }}>Por segurança, a equipe confirma alguns dados antes de trocar o número. Depois disso, entre com o número novo.</p>
          <Link href="/entrar" className="btn btn--outline">Voltar para entrar</Link>
        </div>
      )}
    </div>
  );
}
