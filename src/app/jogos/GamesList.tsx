"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { MODALITIES, MODALITY_LIST, type ModalityId } from "@/domain/modalities";
import { STATUS_LABEL, type Game, type GameCheckStatus } from "@/domain/games";
import { entryToText } from "@/domain/entry-text";
import { makeBackup, mergeGames, parseBackup, visibleGames, type LocalGame } from "@/domain/sync";
import { formatBRL } from "@/domain/format";
import { postJson } from "@/lib/api";
import { allLocalGames, putLocalGames, storageKind } from "@/lib/local-games";
import { deleteGame, saveGame } from "@/lib/games-client";
import { StateView } from "@/components/StateView";

type Remote = { id: string; modality: ModalityId; createdAt: string; updatedAt: string; game?: Game };
type Check = { id: string; status?: GameCheckStatus; statusLabel?: string; awards?: { label: string; contest: number; amount: number | null }[] };
type State =
  | { kind: "loading" }
  | { kind: "guest"; local: LocalGame[] }
  | { kind: "ready"; plan: "free" | "plus"; local: LocalGame[]; orphans: Remote[]; limit: number | null; count: number }
  | { kind: "error" };

const STATUS_ORDER: GameCheckStatus[] = ["premio-identificado", "aguardando-rateio", "aguardando-sorteio", "conferido-sem-premio"];
const badgeFor = (s?: string) => (s === "premio-identificado" ? "badge--ok" : s === "conferido-sem-premio" ? "badge--off" : "badge--pending");

export function GamesList({ freeLimit }: { freeLimit: number }) {
  const justSaved = useSearchParams().get("salvo") === "1";
  const [state, setState] = useState<State>({ kind: "loading" });
  const [checks, setChecks] = useState<Record<string, Check>>({});
  const [modality, setModality] = useState<ModalityId | "all">("all");
  const [status, setStatus] = useState<GameCheckStatus | "all">("all");
  const [confirming, setConfirming] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(justSaved ? "Jogo salvo." : null);
  const [memoryOnly, setMemoryOnly] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    try {
      setMemoryOnly((await storageKind()) === "memory");
      let local = await allLocalGames();
      const res = await fetch("/api/jogos", { credentials: "same-origin" });
      if (res.status === 401) { setState({ kind: "guest", local: visibleGames(local) }); return; }
      if (!res.ok) throw new Error();
      const data = (await res.json()) as { plan: "free" | "plus"; games: Remote[] };
      // Plus: a nuvem completa o aparelho (outro aparelho, dados limpos).
      const fromCloud: LocalGame[] = data.games.filter((g) => g.game).map((g) => ({ game: g.game!, source: "manual", createdAt: g.createdAt, updatedAt: g.updatedAt }));
      if (fromCloud.length) { local = mergeGames(local, fromCloud); await putLocalGames(local); }
      const registered = new Set(data.games.map((g) => g.id));
      const visible = visibleGames(local).filter((g) => registered.has(g.game.id));
      const localIds = new Set(visible.map((g) => g.game.id));
      setState({
        kind: "ready", plan: data.plan, local: visible,
        orphans: data.games.filter((g) => !localIds.has(g.id)),
        limit: data.plan === "free" ? freeLimit : null, count: data.games.length,
      });
      const games = visible.map((g) => g.game);
      if (games.length) {
        const { status: st, data: lote } = await postJson<{ results: Check[] }>("/api/conferir/lote", { games: games.slice(0, data.plan === "plus" ? 500 : freeLimit) });
        if (st === 200) setChecks(Object.fromEntries(lote.results.map((r) => [r.id, r])));
      }
    } catch {
      setState({ kind: "error" });
    }
  }, [freeLimit]);

  useEffect(() => { void load(); }, [load]);

  const games = state.kind === "ready" || state.kind === "guest" ? state.local : [];
  const filtered = useMemo(() => games.filter((g) =>
    (modality === "all" || g.game.modality === modality) && (status === "all" || checks[g.game.id]?.status === status),
  ), [games, modality, status, checks]);

  async function remove(id: string) {
    setConfirming(null);
    const ok = await deleteGame(id);
    setNotice(ok ? "Jogo excluído." : "Não foi possível excluir agora.");
    await load();
  }

  function downloadBackup() {
    const blob = new Blob([JSON.stringify(makeBackup(games), null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `juntae-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  async function importBackup(file: File) {
    const parsed = parseBackup(await file.text());
    if (!parsed.ok) { setNotice(parsed.error); return; }
    const existing = new Set(games.map((g) => g.game.id));
    let saved = 0, blocked = 0;
    let lastError = "";
    for (const g of parsed.games) {
      if (existing.has(g.game.id)) continue;
      const r = await saveGame(g.game, "importado");
      if (r.ok) saved++; else { blocked++; lastError = r.message; }
    }
    setNotice(`${saved} jogo(s) restaurado(s)${blocked ? `, ${blocked} não restaurado(s): ${lastError}` : ""}${parsed.rejected ? `, ${parsed.rejected} inválido(s) ignorado(s)` : ""}.`);
    await load();
  }

  if (state.kind === "loading") return <div className="card"><StateView kind="loading" title="Carregando seus jogos" /></div>;
  if (state.kind === "error") return <div className="card"><StateView kind="error" action={<button className="btn btn--outline" onClick={() => void load()}>Tentar novamente</button>} /></div>;

  return (
    <div className="stack" style={{ gap: 16 }}>
      {notice && <p className="demo-banner" role="status" style={{ margin: 0 }}>{notice}</p>}

      {state.kind === "guest" ? (
        <div className="card stack">
          <StateView kind="empty" title="Entre para ver e salvar seus jogos"
            text={`O cadastro é rápido. No plano Free você guarda até ${freeLimit} jogos neste aparelho.`}
            action={<Link href="/entrar?proximo=/jogos" className="btn btn--primary">Entrar ou criar conta</Link>} />
        </div>
      ) : (
        <section className="card stack" aria-labelledby="armazenamento">
          <div className="card__head" style={{ marginBottom: 0 }}>
            <h2 id="armazenamento" style={{ margin: 0 }}>{state.plan === "plus" ? "Backup na nuvem ativo" : "Jogos neste aparelho"}</h2>
            <span className={`badge ${state.plan === "plus" ? "badge--plus" : "badge--off"}`}>{state.plan === "plus" ? "Plus" : `${state.count} de ${state.limit}`}</span>
          </div>
          {state.plan === "free" ? (
            <p className="small muted" style={{ margin: 0 }} role="note">
              No plano Free os jogos ficam só neste aparelho. Se você limpar os dados do navegador ou trocar de aparelho, eles se perdem. Baixe um backup de vez em quando.
            </p>
          ) : (
            <p className="small muted" style={{ margin: 0 }}>Seus jogos ficam guardados com segurança na sua conta e aparecem em qualquer aparelho.</p>
          )}
          {memoryOnly && <p className="small" role="alert" style={{ margin: 0, color: "var(--c-danger)" }}>Este navegador não permite guardar dados. Os jogos desta aba somem ao fechá-la.</p>}
          <div className="row">
            <button type="button" className="btn btn--outline" onClick={downloadBackup} disabled={!games.length}>Baixar backup (JSON)</button>
            <button type="button" className="btn btn--outline" onClick={() => fileRef.current?.click()}>Restaurar backup</button>
            <input ref={fileRef} type="file" accept="application/json,.json" hidden aria-label="Arquivo de backup" onChange={(e) => { const f = e.target.files?.[0]; if (f) void importBackup(f); e.target.value = ""; }} />
            {state.plan === "plus" && (
              <>
                <a className="btn btn--ghost" href="/api/jogos/exportar?formato=txt">Exportar TXT</a>
                <a className="btn btn--ghost" href="/api/jogos/exportar?formato=pdf">Exportar PDF</a>
              </>
            )}
          </div>
        </section>
      )}

      {games.length > 0 && (
        <section className="section" aria-labelledby="filtros">
          <h2 id="filtros" className="sr-only">Filtros</h2>
          <div className="chips" role="group" aria-label="Filtrar por modalidade">
            <button type="button" className="chip" aria-pressed={modality === "all"} onClick={() => setModality("all")}>Todas</button>
            {MODALITY_LIST.filter((m) => games.some((g) => g.game.modality === m.id)).map((m) => (
              <button key={m.id} type="button" className="chip" aria-pressed={modality === m.id} onClick={() => setModality(m.id)}>{m.name}</button>
            ))}
          </div>
          <div className="chips chips--wrap" role="group" aria-label="Filtrar por status">
            <button type="button" className="chip" aria-pressed={status === "all"} onClick={() => setStatus("all")}>Todos os status</button>
            {STATUS_ORDER.map((s) => (
              <button key={s} type="button" className="chip" aria-pressed={status === s} onClick={() => setStatus(s)}>{STATUS_LABEL[s]}</button>
            ))}
          </div>
        </section>
      )}

      {state.kind === "ready" && games.length === 0 && state.orphans.length === 0 && (
        <div className="card">
          <StateView kind="empty" title="Você ainda não tem jogos" text="Cadastre manualmente, leia um comprovante ou use o gerador de uma modalidade."
            action={<Link href="/jogos/novo" className="btn btn--primary">Cadastrar primeiro jogo</Link>} />
        </div>
      )}

      {filtered.length > 0 && (
        <ul className="card list" aria-label="Seus jogos">
          {filtered.map(({ game, source }) => {
            const c = checks[game.id];
            const last = game.firstContest + game.contestsCount - 1;
            return (
              <li key={game.id} style={{ padding: "12px 0" }} className="stack">
                <div className="row" style={{ justifyContent: "space-between" }}>
                  <strong>{MODALITIES[game.modality].name}</strong>
                  <span className={`badge ${badgeFor(c?.status)}`}>{c?.statusLabel ?? "Conferindo…"}</span>
                </div>
                <span className="mono" style={{ overflowWrap: "anywhere" }}>{entryToText(game.entry)}</span>
                <span className="small muted">
                  Concurso {game.firstContest}{game.contestsCount > 1 ? ` a ${last} (Teimosinha)` : ""}{source === "scanner" ? " · lido de comprovante" : source === "gerador" ? " · gerado" : ""}
                </span>
                {c?.awards?.map((a) => (
                  <span key={`${a.contest}-${a.label}`} className="small">{a.label} no concurso {a.contest} · {a.amount === null ? "valor após o rateio" : `${formatBRL(a.amount)} (fictício)`}</span>
                ))}
                <div className="row">
                  {confirming === game.id ? (
                    <>
                      <span className="small">Excluir este jogo?</span>
                      <button type="button" className="btn btn--danger" onClick={() => void remove(game.id)}>Excluir</button>
                      <button type="button" className="btn btn--ghost" onClick={() => setConfirming(null)}>Cancelar</button>
                    </>
                  ) : (
                    <button type="button" className="btn btn--ghost" onClick={() => setConfirming(game.id)} aria-label={`Excluir jogo de ${MODALITIES[game.modality].name}, concurso ${game.firstContest}`}>Excluir</button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {games.length > 0 && filtered.length === 0 && <div className="card"><StateView kind="empty" title="Nenhum jogo com esses filtros" /></div>}

      {state.kind === "ready" && state.orphans.length > 0 && (
        <section className="card stack" aria-labelledby="outros">
          <h2 id="outros" style={{ margin: 0 }}>Jogos guardados em outro aparelho</h2>
          <p className="small muted" style={{ margin: 0 }}>
            Estes jogos contam no seu limite, mas o conteúdo não está neste navegador (outro aparelho ou dados apagados). Restaure um backup ou exclua para liberar espaço.
          </p>
          <ul className="list">
            {state.orphans.map((o) => (
              <li key={o.id} className="row" style={{ justifyContent: "space-between", padding: "8px 0" }}>
                <span>{MODALITIES[o.modality].name} · salvo em {new Date(o.createdAt).toLocaleDateString("pt-BR")}</span>
                <button type="button" className="btn btn--ghost" onClick={() => void remove(o.id)}>Excluir registro</button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
