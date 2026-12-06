"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { postJson } from "@/lib/api";

type Status = { enrolled: boolean; pending: boolean; required: boolean; verified: boolean };
type Res = { error?: string; message?: string; secret?: string; uri?: string; status?: string };

/** Cadastro e confirmação do aplicativo autenticador (Google Authenticator, Microsoft Authenticator…). */
export function MfaPanel() {
  const router = useRouter();
  const [st, setSt] = useState<Status | null>(null);
  const [setup, setSetup] = useState<{ secret: string; uri: string } | null>(null);
  const [code, setCode] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch("/api/equipe/mfa", { credentials: "same-origin" }).then((r) => r.json()).then(setSt).catch(() => setMsg("Não foi possível carregar."));
  }, []);

  async function start() {
    setBusy(true); setMsg(null);
    const { status, data } = await postJson<Res>("/api/equipe/mfa", { action: "iniciar" });
    setBusy(false);
    if (status !== 200 || !data.secret || !data.uri) return setMsg(data.message ?? "Não foi possível iniciar.");
    setSetup({ secret: data.secret, uri: data.uri });
  }

  async function confirm(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setMsg(null);
    const { status, data } = await postJson<Res>("/api/equipe/mfa", { action: "confirmar", code });
    setBusy(false);
    if (status !== 200) { setCode(""); return setMsg(data.message ?? "Código incorreto."); }
    router.replace("/admin");
    router.refresh();
  }

  if (!st) return <section className="card" aria-busy="true"><div className="skeleton" style={{ width: "60%" }} /></section>;

  const needsSetup = !st.enrolled && !setup;
  return (
    <section className="card stack" aria-labelledby="mfa">
      <h2 id="mfa" style={{ margin: 0 }}>Código do aplicativo autenticador</h2>
      <p className="muted small" style={{ margin: 0 }}>
        Para proteger os dados dos clientes, toda a equipe confirma um segundo código para abrir o painel. O código vale por 12 horas neste aparelho.
      </p>
      {st.verified && <p className="small" style={{ margin: 0 }}>Confirmado neste aparelho.</p>}
      {needsSetup && (
        <>
          <p className="small" style={{ margin: 0 }}>1. Instale um aplicativo autenticador no celular (Google Authenticator, Microsoft Authenticator ou outro).</p>
          <button type="button" className="btn btn--primary" onClick={start} disabled={busy}>Cadastrar meu autenticador</button>
        </>
      )}
      {setup && (
        <div className="stack">
          <p className="small" style={{ margin: 0 }}>2. No aplicativo, escolha “Inserir chave de configuração” e digite a chave abaixo (ou toque no botão, no celular).</p>
          <code style={{ fontSize: "1.1rem", letterSpacing: "0.08em", wordBreak: "break-all" }} aria-label="Chave de configuração">{setup.secret.match(/.{1,4}/g)?.join(" ")}</code>
          <a className="btn btn--ghost" href={setup.uri}>Abrir no aplicativo autenticador</a>
          <p className="muted small" style={{ margin: 0 }}>A chave aparece só agora. Não envie a ninguém nem tire print para compartilhar.</p>
        </div>
      )}
      {(st.enrolled || setup) && (
        <form onSubmit={confirm} className="stack">
          <label htmlFor="mfa-code" className="small">{setup ? "3. Digite o código de 6 dígitos que o aplicativo mostra" : "Digite o código de 6 dígitos do aplicativo autenticador"}</label>
          <input id="mfa-code" className="input" inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} required />
          <button type="submit" className="btn btn--primary" disabled={busy || code.length !== 6}>Confirmar</button>
        </form>
      )}
      {msg && <p role="alert" className="small" style={{ margin: 0 }}>{msg}</p>}
      <p className="muted small" style={{ margin: 0 }}>Perdeu o celular? Peça ao proprietário para zerar seu autenticador em Admin › Permissões.</p>
    </section>
  );
}
