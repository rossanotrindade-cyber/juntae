"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { postJson } from "@/lib/api";
import { formatDateTimeBR } from "@/domain/format";
import { StateView } from "@/components/StateView";

type Device = { id: string; device: string; since: string; lastUsedAt: string; current: boolean };
type Account = { name: string; phone: string; plan: string; createdAt: string; marketing: { granted: boolean; at: string }; devices: Device[] };
type Res = { error?: string; message?: string; masked?: string; devCode?: string; phone?: string };

const CONFIRM = "EXCLUIR";

/** Limpa o que o Juntaê guardou neste aparelho (jogos locais e preferências). */
async function clearThisDevice() {
  try { indexedDB.deleteDatabase("juntae"); } catch { /* sem IndexedDB */ }
  try { for (const k of Object.keys(localStorage)) if (k.startsWith("juntae:")) localStorage.removeItem(k); } catch { /* bloqueado */ }
}

export function AccountSettings() {
  const router = useRouter();
  const [acct, setAcct] = useState<Account | null>(null);
  const [state, setState] = useState<"loading" | "guest" | "error" | "ok">("loading");
  const [notice, setNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/conta", { credentials: "same-origin" });
      if (res.status === 401) return setState("guest");
      if (!res.ok) return setState("error");
      setAcct(await res.json()); setState("ok");
    } catch { setState("error"); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function call(url: string, body: unknown, done: string): Promise<Res | null> {
    setBusy(true); setNotice(null);
    try {
      const { status, data } = await postJson<Res>(url, body);
      if (status >= 400) { setNotice({ kind: "error", text: data.message ?? "Não foi possível concluir" }); return null; }
      setNotice({ kind: "ok", text: done });
      return data;
    } catch {
      setNotice({ kind: "error", text: "Sem conexão. Tente de novo." });
      return null;
    } finally { setBusy(false); }
  }

  if (state === "loading") return <div className="card"><StateView kind="loading" /></div>;
  if (state === "error") return <div className="card"><StateView kind="error" text="Não foi possível carregar sua conta agora." /></div>;
  if (state === "guest" || !acct) {
    return (
      <section className="card stack">
        <p style={{ margin: 0 }}>Entre para ver e gerenciar seus dados.</p>
        <Link href="/entrar?proximo=/perfil/conta" className="btn btn--primary">Entrar</Link>
      </section>
    );
  }

  return (
    <div className="stack" style={{ gap: 16 }}>
      {notice && <p className="demo-banner" role={notice.kind === "error" ? "alert" : "status"} style={notice.kind === "error" ? { background: "var(--c-danger-bg)", color: "var(--c-danger)", margin: 0 } : { margin: 0 }}>{notice.text}</p>}
      <NameCard acct={acct} busy={busy} onSave={async (name) => { if (await call("/api/conta", { action: "nome", name }, "Nome atualizado.")) await load(); }} />
      <PhoneCard acct={acct} busy={busy} call={call} onDone={load} />
      <MarketingCard initial={acct.marketing.granted} busy={busy} onChange={(granted) => call("/api/conta", { action: "marketing", granted }, granted ? "Você vai receber novidades." : "Você não vai mais receber novidades.")} />
      <DevicesCard acct={acct} busy={busy} call={call} onDone={load} />
      <section className="card stack" aria-labelledby="h-baixar">
        <h2 id="h-baixar" style={{ margin: 0 }}>Baixar meus dados</h2>
        <p className="small muted" style={{ margin: 0 }}>Um arquivo com o que está guardado nos nossos servidores: perfil, consentimentos, aparelhos, jogos salvos na nuvem, leituras, notificações, assinatura e atendimento. Jogos guardados só neste aparelho saem em <Link href="/jogos">Jogos</Link> &gt; Exportar.</p>
        <a className="btn btn--outline" href="/api/conta/dados" download>Baixar arquivo (JSON)</a>
      </section>
      <DeleteCard busy={busy} onDelete={async (confirmacao) => {
        const r = await call("/api/conta/excluir", { confirmacao }, "Conta excluída.");
        if (r) { await clearThisDevice(); router.replace("/?conta=excluida"); router.refresh(); }
      }} />
    </div>
  );
}

function MarketingCard({ initial, busy, onChange }: { initial: boolean; busy: boolean; onChange: (granted: boolean) => Promise<Res | null> }) {
  const [granted, setGranted] = useState(initial);
  return (
    <section className="card stack" aria-labelledby="h-comunicacoes">
      <h2 id="h-comunicacoes" style={{ margin: 0 }}>Comunicações</h2>
      <label className="check">
        <input type="checkbox" checked={granted} disabled={busy}
          onChange={async (e) => { const v = e.target.checked; setGranted(v); if (!(await onChange(v))) setGranted(!v); }} />
        Quero receber novidades do Juntaê por WhatsApp (opcional)
      </label>
      <p className="small muted" style={{ margin: 0 }}>Avisos de resultado são configurados em Notificações, no Perfil. Esta opção é só para novidades.</p>
    </section>
  );
}

function NameCard({ acct, busy, onSave }: { acct: Account; busy: boolean; onSave: (name: string) => Promise<void> }) {
  const [name, setName] = useState(acct.name);
  return (
    <section className="card stack" aria-labelledby="h-dados">
      <h2 id="h-dados" style={{ margin: 0 }}>Seus dados</h2>
      <form className="stack" style={{ gap: 8 }} onSubmit={(e) => { e.preventDefault(); void onSave(name); }}>
        <div className="field">
          <label htmlFor="acct-name">Nome</label>
          <input id="acct-name" className="input" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} minLength={2} maxLength={80} required />
        </div>
        <button className="btn btn--outline" disabled={busy || name.trim() === acct.name}>Salvar nome</button>
      </form>
      <p className="small muted" style={{ margin: 0 }}>Conta criada em {formatDateTimeBR(acct.createdAt)} · Plano {acct.plan === "plus" ? "Plus" : "Free"}</p>
    </section>
  );
}

function PhoneCard({ acct, busy, call, onDone }: { acct: Account; busy: boolean; call: (u: string, b: unknown, d: string) => Promise<Res | null>; onDone: () => Promise<void> }) {
  const [step, setStep] = useState<"idle" | "phone" | "code">("idle");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [masked, setMasked] = useState("");
  const [devCode, setDevCode] = useState<string | null>(null);
  return (
    <section className="card stack" aria-labelledby="h-numero">
      <h2 id="h-numero" style={{ margin: 0 }}>WhatsApp</h2>
      <p style={{ margin: 0 }}>Número verificado: <strong>{acct.phone}</strong></p>
      {step === "idle" && <button type="button" className="btn btn--outline" onClick={() => setStep("phone")}>Trocar número</button>}
      {step === "phone" && (
        <form className="stack" style={{ gap: 8 }} onSubmit={async (e) => {
          e.preventDefault();
          const r = await call("/api/conta/numero", { step: "codigo", phone }, "Código enviado para o número novo.");
          if (r) { setMasked(r.masked ?? ""); setDevCode(r.devCode ?? null); setCode(""); setStep("code"); }
        }}>
          <div className="field">
            <label htmlFor="new-phone">Número novo (com DDD)</label>
            <input id="new-phone" className="input" type="tel" inputMode="tel" autoComplete="tel-national" placeholder="(11) 98765-4321" value={phone} onChange={(e) => setPhone(e.target.value)} required />
          </div>
          <p className="small muted" style={{ margin: 0 }}>Enviaremos um código para o número novo. Ao confirmar, os outros aparelhos são desconectados.</p>
          <div className="row">
            <button className="btn btn--primary" disabled={busy}>Enviar código</button>
            <button type="button" className="btn btn--ghost" onClick={() => setStep("idle")}>Cancelar</button>
          </div>
        </form>
      )}
      {step === "code" && (
        <form className="stack" style={{ gap: 8 }} onSubmit={async (e) => {
          e.preventDefault();
          const r = await call("/api/conta/numero", { step: "confirmar", phone, code }, "Número trocado. Os outros aparelhos foram desconectados.");
          if (r) { setStep("idle"); setPhone(""); await onDone(); }
        }}>
          <p style={{ margin: 0 }}>Código enviado para <strong>{masked}</strong>.</p>
          {devCode && <p className="demo-banner" role="note" data-testid="dev-code">Ambiente de desenvolvimento: o envio por WhatsApp é simulado. Código: <strong>{devCode}</strong></p>}
          <div className="field">
            <label htmlFor="change-code">Código de 6 dígitos</label>
            <input id="change-code" className="input" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} required />
          </div>
          <div className="row">
            <button className="btn btn--primary" disabled={busy || code.length !== 6}>Confirmar troca</button>
            <button type="button" className="btn btn--ghost" onClick={() => setStep("idle")}>Cancelar</button>
          </div>
        </form>
      )}
    </section>
  );
}

function DevicesCard({ acct, busy, call, onDone }: { acct: Account; busy: boolean; call: (u: string, b: unknown, d: string) => Promise<Res | null>; onDone: () => Promise<void> }) {
  const others = acct.devices.filter((d) => !d.current);
  return (
    <section className="card stack" aria-labelledby="h-aparelhos">
      <h2 id="h-aparelhos" style={{ margin: 0 }}>Aparelhos conectados</h2>
      <ul className="list" data-testid="devices">
        {acct.devices.map((d) => (
          <li key={d.id} className="row" style={{ justifyContent: "space-between", padding: "8px 0", gap: 8 }}>
            <span>
              <strong>{d.device}</strong>{d.current && <span className="small muted"> · este aparelho</span>}
              <br /><span className="small muted">Último uso {formatDateTimeBR(d.lastUsedAt)} · desde {formatDateTimeBR(d.since)}</span>
            </span>
            {!d.current && <button type="button" className="btn btn--ghost" disabled={busy} onClick={async () => { if (await call("/api/conta", { action: "desconectar", id: d.id }, "Aparelho desconectado.")) await onDone(); }}>Desconectar</button>}
          </li>
        ))}
      </ul>
      {others.length > 1 && <button type="button" className="btn btn--outline" disabled={busy} onClick={async () => { if (await call("/api/conta", { action: "desconectar_outros" }, "Outros aparelhos desconectados.")) await onDone(); }}>Desconectar todos os outros</button>}
      <p className="small muted" style={{ margin: 0 }}>Não reconhece um aparelho? Desconecte. Para entrar de novo nele, será preciso um código no seu WhatsApp.</p>
    </section>
  );
}

function DeleteCard({ busy, onDelete }: { busy: boolean; onDelete: (c: string) => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  return (
    <section className="card stack" aria-labelledby="h-excluir">
      <h2 id="h-excluir" style={{ margin: 0 }}>Excluir conta</h2>
      <p className="small muted" style={{ margin: 0 }}>Apaga seu perfil, jogos salvos na nuvem, leituras, notificações e conversas do atendimento, e desconecta todos os aparelhos. Não dá para desfazer. Se você tem assinatura Plus ativa, cancele antes.</p>
      {!open ? (
        <button type="button" className="btn btn--outline" onClick={() => setOpen(true)}>Quero excluir minha conta</button>
      ) : (
        <form className="stack" style={{ gap: 8 }} onSubmit={(e) => { e.preventDefault(); void onDelete(text); }}>
          <div className="field">
            <label htmlFor="delete-confirm">Para confirmar, digite {CONFIRM}</label>
            <input id="delete-confirm" className="input" value={text} onChange={(e) => setText(e.target.value)} autoComplete="off" required />
          </div>
          <div className="row">
            <button className="btn btn--danger" disabled={busy || text !== CONFIRM}>Excluir definitivamente</button>
            <button type="button" className="btn btn--ghost" onClick={() => { setOpen(false); setText(""); }}>Cancelar</button>
          </div>
        </form>
      )}
    </section>
  );
}
