"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { postJson } from "@/lib/api";
import { StateView } from "@/components/StateView";
import { ChatRoom } from "./ChatRoom";

/** Abre ou retoma o atendimento do bolão. Exige cadastro verificado (o servidor confere). */
export function ChatEntry({ poolId }: { poolId: string }) {
  const [state, setState] = useState<{ kind: "loading" } | { kind: "login" } | { kind: "error"; message: string } | { kind: "ok"; id: string }>({ kind: "loading" });
  useEffect(() => {
    postJson<{ conversation?: { id: string }; message?: string }>("/api/chat", { poolId }).then(({ status, data }) => {
      if (status === 401) setState({ kind: "login" });
      else if (data.conversation) setState({ kind: "ok", id: data.conversation.id });
      else setState({ kind: "error", message: data.message ?? "Atendimento indisponível" });
    }).catch(() => setState({ kind: "error", message: "Sem conexão" }));
  }, [poolId]);
  if (state.kind === "loading") return <div className="card"><StateView kind="loading" title="Abrindo atendimento" /></div>;
  if (state.kind === "login") return (
    <div className="card"><StateView kind="empty" title="Cadastro necessário" text="Para conversar com um atendente, entre com seu WhatsApp verificado."
      action={<Link className="btn btn--primary" href={`/entrar?proximo=${encodeURIComponent(`/chat/${poolId}`)}`}>Entrar ou criar conta</Link>} /></div>
  );
  if (state.kind === "error") return <div className="card"><StateView kind="error" text={state.message} action={<Link href="/bolao" className="btn btn--outline">Voltar ao Bolão</Link>} /></div>;
  return <ChatRoom conversationId={state.id} />;
}
