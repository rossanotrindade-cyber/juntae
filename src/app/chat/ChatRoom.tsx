"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { postJson } from "@/lib/api";
import { formatDateTimeBR } from "@/domain/format";
import { StateView } from "@/components/StateView";

type Msg = { id: string; author: "user" | "agent" | "system"; mine: boolean; text: string; at: string; attachment: string | null };
type Conv = { id: string; poolTitle: string; state: string; stateLabel: string; userName?: string; agentId?: string | null };
type Data = { conversation: Conv; messages: Msg[]; contentHidden?: boolean; canClaim: boolean; canReply: boolean };
type Agent = { id: string; name: string };

/** Sala de conversa (cliente ou equipe). Atualiza por consulta periódica; Realtime do Supabase na Fase E. */
export function ChatRoom({ conversationId, agents }: { conversationId: string; agents?: Agent[] }) {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [to, setTo] = useState("");
  const [transferred, setTransferred] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    const res = await fetch(`/api/chat/${conversationId}`, { credentials: "same-origin" });
    if (!res.ok) { setError(res.status === 401 ? "Entre para continuar" : "Conversa não encontrada"); return; }
    setData((await res.json()) as Data);
  }, [conversationId]);

  useEffect(() => {
    if (transferred) return;
    void load();
    const t = setInterval(() => void load(), 3000);
    return () => clearInterval(t);
  }, [load, transferred]);
  useEffect(() => { endRef.current?.scrollIntoView?.({ block: "nearest" }); }, [data?.messages.length]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    const { status, data: r } = await postJson<{ message?: string }>(`/api/chat/${conversationId}`, { text });
    if (status === 201) { setText(""); setNotice(null); } else setNotice(r.message ?? "Não foi possível enviar");
    await load();
  }

  async function action(body: Record<string, string>, done: string) {
    const { status, data: r } = await postJson<{ message?: string }>(`/api/chat/${conversationId}/acoes`, body);
    setNotice(status === 200 ? done : r.message ?? "Não foi possível concluir");
    // Quem transferiu deixa de ver a conversa (só o novo responsável e a supervisão).
    if (status === 200 && body.action === "transfer") { setTransferred(true); return; }
    await load();
  }

  async function upload(file: File) {
    const form = new FormData();
    form.append("arquivo", file);
    const res = await fetch(`/api/chat/${conversationId}/anexos`, { method: "POST", body: form, credentials: "same-origin" });
    if (!res.ok) setNotice(((await res.json().catch(() => ({}))) as { message?: string }).message ?? "Não foi possível anexar");
    await load();
  }

  if (transferred) {
    return (
      <div className="card stack">
        <p role="status" style={{ margin: 0 }}>Conversa transferida.</p>
        <a className="btn btn--outline" href="/admin/atendimento">Voltar à central de atendimento</a>
      </div>
    );
  }
  if (error) return <div className="card"><StateView kind="error" title={error} /></div>;
  if (!data) return <div className="card"><StateView kind="loading" /></div>;
  const c = data.conversation;
  const isAgentView = c.userName !== undefined;

  return (
    <div className="stack" style={{ gap: 12 }}>
      <div className="card row" style={{ justifyContent: "space-between" }}>
        <div><strong>{c.poolTitle}</strong>{isAgentView && <span className="small muted"> · cliente: {c.userName}</span>}</div>
        <span className="badge badge--off" data-testid="chat-state">{c.stateLabel}</span>
      </div>
      {notice && <p className="demo-banner" role="status" style={{ margin: 0 }}>{notice}</p>}
      <ol className="card stack chat-log" aria-label="Mensagens" aria-live="polite" tabIndex={0}>
        {data.contentHidden && <li className="muted small">Assuma a conversa para ver as mensagens. Na fila, só aparecem os dados para identificar o atendimento.</li>}
        {data.messages.map((m) => (
          <li key={m.id} className={`chat-msg chat-msg--${m.author}${m.mine ? " chat-msg--mine" : ""}`}>
            <span className="small muted">{m.author === "system" ? "Aviso" : m.mine ? "Você" : m.author === "agent" ? "Atendente" : "Cliente"} · {formatDateTimeBR(m.at)}</span>
            {m.text && <p style={{ margin: 0, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{m.text}</p>}
            {m.attachment && <a href={m.attachment} target="_blank" rel="noopener noreferrer">Ver imagem anexada</a>}
          </li>
        ))}
      </ol>
      <div ref={endRef} />
      {data.canClaim && <button type="button" className="btn btn--primary" onClick={() => void action({ action: "claim" }, "Você assumiu a conversa.")}>Assumir conversa</button>}
      {data.canReply && (
        <form className="card stack" onSubmit={send}>
          <label className="field">Mensagem<textarea className="input" rows={2} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} /></label>
          <div className="row">
            <button className="btn btn--primary">Enviar</button>
            <button type="button" className="btn btn--outline" onClick={() => fileRef.current?.click()}>Anexar imagem</button>
            <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" hidden aria-label="Imagem para anexar" data-testid="chat-file" onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); e.target.value = ""; }} />
            <button type="button" className="btn btn--ghost" onClick={() => void action({ action: "close" }, "Conversa encerrada.")}>Encerrar</button>
          </div>
        </form>
      )}
      {isAgentView && agents && c.state === "em_atendimento" && (
        <form className="card row" onSubmit={(e) => { e.preventDefault(); if (to) void action({ action: "transfer", toAgentId: to }, "Conversa transferida."); }}>
          <label className="field" style={{ flex: "1 1 200px" }}>Transferir para
            <select className="input" value={to} onChange={(e) => setTo(e.target.value)}>
              <option value="">Escolha</option>
              {agents.filter((a) => a.id !== c.agentId).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </label>
          <button className="btn btn--outline">Transferir</button>
        </form>
      )}
      {c.state === "encerrado" && <p className="small muted" style={{ margin: 0 }}>Conversa encerrada. Para uma nova dúvida, abra outro atendimento pelo bolão.</p>}
    </div>
  );
}
