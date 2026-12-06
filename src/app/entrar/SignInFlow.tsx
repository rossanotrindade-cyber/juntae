"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { postJson } from "@/lib/api";

type Step = "phone" | "code" | "profile";
type ApiResult = { error?: string; message?: string; masked?: string; devCode?: string; devNotice?: string; status?: string; ticket?: string };

export function SignInFlow({ termsVersion, privacyVersion }: { termsVersion: string; privacyVersion: string }) {
  const router = useRouter();
  const next = safeNext(useSearchParams().get("proximo"));
  const [step, setStep] = useState<Step>("phone");
  const [phone, setPhone] = useState("");
  const [masked, setMasked] = useState("");
  const [code, setCode] = useState("");
  const [devCode, setDevCode] = useState<string | null>(null);
  const [ticket, setTicket] = useState("");
  const [name, setName] = useState("");
  const [adult, setAdult] = useState(false);
  const [terms, setTerms] = useState(false);
  const [marketing, setMarketing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(fn: () => Promise<void>) {
    setBusy(true); setError(null);
    try { await fn(); } catch { setError("Não foi possível conectar. Verifique a internet e tente de novo."); } finally { setBusy(false); }
  }

  const sendCode = () => run(async () => {
    const { status, data } = await postJson<ApiResult>("/api/auth/start", { phone });
    if (status !== 200) return setError(data.message ?? "Não foi possível enviar o código");
    setMasked(data.masked ?? ""); setDevCode(data.devCode ?? null); setCode(""); setStep("code");
  });

  const verify = () => run(async () => {
    const { status, data } = await postJson<ApiResult>("/api/auth/verify", { phone, code });
    if (status !== 200) return setError(data.message ?? "Código inválido");
    if (data.status === "signup_required") { setTicket(data.ticket ?? ""); setStep("profile"); return; }
    router.replace(next); router.refresh();
  });

  const signup = () => run(async () => {
    const { status, data } = await postJson<ApiResult>("/api/auth/signup", { ticket, name, adult, termsVersion: terms ? termsVersion : "", privacyVersion: terms ? privacyVersion : "", marketingOptIn: marketing });
    if (status !== 201) return setError(data.message ?? "Não foi possível concluir o cadastro");
    router.replace(next); router.refresh();
  });

  return (
    <div className="card stack" style={{ gap: 16 }}>
      {error && <p className="demo-banner" role="alert" style={{ background: "var(--c-danger-bg)", color: "var(--c-danger)" }}>{error}</p>}

      {step === "phone" && (
        <form className="stack" style={{ gap: 12 }} onSubmit={(e) => { e.preventDefault(); void sendCode(); }}>
          <div className="field">
            <label htmlFor="phone">WhatsApp (com DDD)</label>
            <input id="phone" className="input" type="tel" inputMode="tel" autoComplete="tel-national" placeholder="(11) 98765-4321" value={phone} onChange={(e) => setPhone(e.target.value)} required aria-describedby="phone-help" />
            <span id="phone-help" className="small muted">Enviaremos um código de 6 dígitos por WhatsApp.</span>
          </div>
          <button className="btn btn--primary btn--block" disabled={busy}>{busy ? "Enviando…" : "Receber código"}</button>
          <Link href="/entrar/recuperar" className="small" style={{ textAlign: "center" }}>Perdi o acesso ao meu número</Link>
        </form>
      )}

      {step === "code" && (
        <form className="stack" style={{ gap: 12 }} onSubmit={(e) => { e.preventDefault(); void verify(); }}>
          <p style={{ margin: 0 }}>Enviamos um código para <strong>{masked}</strong>.</p>
          {devCode && (
            <p className="demo-banner" role="note" data-testid="dev-code">
              Ambiente de desenvolvimento: o envio por WhatsApp é simulado. Código: <strong>{devCode}</strong>
            </p>
          )}
          <div className="field">
            <label htmlFor="code">Código de 6 dígitos</label>
            <input id="code" className="input" inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} required />
          </div>
          <button className="btn btn--primary btn--block" disabled={busy || code.length !== 6}>{busy ? "Confirmando…" : "Confirmar"}</button>
          <button type="button" className="btn btn--ghost btn--block" onClick={() => setStep("phone")}>Trocar número</button>
        </form>
      )}

      {step === "profile" && (
        <form className="stack" style={{ gap: 12 }} onSubmit={(e) => { e.preventDefault(); void signup(); }}>
          <p style={{ margin: 0 }}>Número confirmado. Falta pouco para criar sua conta.</p>
          <div className="field">
            <label htmlFor="name">Seu nome</label>
            <input id="name" className="input" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} required minLength={2} maxLength={80} />
          </div>
          <label className="check"><input type="checkbox" checked={adult} onChange={(e) => setAdult(e.target.checked)} required /> Declaro que tenho 18 anos ou mais.</label>
          <label className="check">
            <input type="checkbox" checked={terms} onChange={(e) => setTerms(e.target.checked)} required />
            <span>Li e aceito os <Link href="/termos" target="_blank">termos de uso</Link> e a <Link href="/privacidade" target="_blank">política de privacidade</Link>.</span>
          </label>
          <label className="check"><input type="checkbox" checked={marketing} onChange={(e) => setMarketing(e.target.checked)} /> Quero receber novidades do Juntaê por WhatsApp (opcional).</label>
          <button className="btn btn--primary btn--block" disabled={busy}>{busy ? "Criando…" : "Criar conta"}</button>
        </form>
      )}
    </div>
  );
}

/** Evita redirecionamento aberto: só caminhos internos. */
function safeNext(v: string | null): string {
  // só caminhos internos: "//x", "/\\x" e caracteres de controle levariam para outro site (open redirect)
  return v && v.startsWith("/") && !/^\/[\/\\]/.test(v) && !/[\u0000-\u001F\u007F]/.test(v) ? v : "/perfil";
}
