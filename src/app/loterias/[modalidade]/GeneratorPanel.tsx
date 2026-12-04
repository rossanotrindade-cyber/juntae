"use client";

import { useState } from "react";
import Link from "next/link";
import { BET_RULES } from "@/domain/bet-rules";
import type { GameEntry } from "@/domain/checking";
import { entryToText } from "@/domain/entry-text";
import type { ModalityId } from "@/domain/modalities";
import { postJson } from "@/lib/api";

type Resp = { entries?: GameEntry[]; notice?: string; coverage?: string; message?: string; error?: string };
const nums = (s: string) => s.split(/[\s,;]+/).filter(Boolean).map(Number);

function saveHref(modality: ModalityId, e: GameEntry) {
  if (e.kind !== "pick") return `/jogos/novo?modalidade=${modality}`;
  const q = new URLSearchParams({ modalidade: modality, numeros: e.numbers.join(",") });
  if (e.clovers) q.set("trevos", e.clovers.join(","));
  return `/jogos/novo?${q}`;
}

export function GeneratorPanel({ modality, name }: { modality: ModalityId; name: string }) {
  const rule = BET_RULES[modality].rule;
  const pick = rule.kind === "pick";
  const wheelable = pick && !rule.clovers && !rule.extra && rule.marks[0] !== rule.marks[1];
  const [count, setCount] = useState(1);
  const [result, setResult] = useState<Resp | null>(null);
  const [plusMsg, setPlusMsg] = useState<string | null>(null);
  const [fixed, setFixed] = useState("");
  const [excluded, setExcluded] = useState("");
  const [evens, setEvens] = useState("");
  const [sumMin, setSumMin] = useState("");
  const [sumMax, setSumMax] = useState("");
  const [chosen, setChosen] = useState("");
  const [busy, setBusy] = useState(false);

  async function run(body: Record<string, unknown>) {
    setBusy(true); setPlusMsg(null);
    try {
      const { status, data } = await postJson<Resp>("/api/gerador", { modality, ...body });
      if (status === 403 && data.error === "plus_required") { setPlusMsg(data.message ?? "Recurso Plus"); setResult(null); }
      else setResult(data);
    } catch { setResult({ message: "Sem conexão. Tente novamente." }); }
    finally { setBusy(false); }
  }

  const opt = (s: string) => (s.trim() === "" ? undefined : Number(s));

  return (
    <div className="stack" style={{ gap: 16 }}>
      <section className="card stack" aria-labelledby="gen-free">
        <h2 id="gen-free" style={{ margin: 0 }}>Gerador aleatório</h2>
        <p className="small muted" style={{ margin: 0 }}>Sorteia combinações de {name} ao acaso, com a quantidade mínima de marcações. Grátis.</p>
        <div className="row" style={{ alignItems: "flex-end" }}>
          <div className="field" style={{ flex: "0 1 160px" }}>
            <label htmlFor="gen-count">Quantidade</label>
            <select id="gen-count" className="input" value={count} onChange={(e) => setCount(Number(e.target.value))}>
              {[1, 2, 3, 5, 10].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </div>
          <button type="button" className="btn btn--primary" disabled={busy} onClick={() => void run({ mode: "random", count })}>Gerar</button>
        </div>
      </section>

      {pick && (
        <section className="card stack" aria-labelledby="gen-plus">
          <div className="card__head" style={{ marginBottom: 0 }}>
            <h2 id="gen-plus" style={{ margin: 0 }}>Gerador com filtros</h2>
            <span className="badge badge--plus">Plus</span>
          </div>
          <div className="row">
            <div className="field" style={{ flex: "1 1 180px" }}><label htmlFor="f-fixed">Números fixos</label><input id="f-fixed" className="input" inputMode="numeric" value={fixed} onChange={(e) => setFixed(e.target.value)} /></div>
            <div className="field" style={{ flex: "1 1 180px" }}><label htmlFor="f-excl">Números excluídos</label><input id="f-excl" className="input" inputMode="numeric" value={excluded} onChange={(e) => setExcluded(e.target.value)} /></div>
          </div>
          <div className="row">
            <div className="field" style={{ flex: "1 1 100px" }}><label htmlFor="f-evens">Qtde. de pares</label><input id="f-evens" className="input" inputMode="numeric" value={evens} onChange={(e) => setEvens(e.target.value)} /></div>
            <div className="field" style={{ flex: "1 1 100px" }}><label htmlFor="f-smin">Soma mínima</label><input id="f-smin" className="input" inputMode="numeric" value={sumMin} onChange={(e) => setSumMin(e.target.value)} /></div>
            <div className="field" style={{ flex: "1 1 100px" }}><label htmlFor="f-smax">Soma máxima</label><input id="f-smax" className="input" inputMode="numeric" value={sumMax} onChange={(e) => setSumMax(e.target.value)} /></div>
          </div>
          <button type="button" className="btn btn--outline" disabled={busy}
            onClick={() => void run({ mode: "filters", count, filters: { fixed: nums(fixed), excluded: nums(excluded), evens: opt(evens), sumMin: opt(sumMin), sumMax: opt(sumMax) } })}>
            Gerar com filtros
          </button>

          {wheelable && (
            <>
              <h3 style={{ margin: "8px 0 0" }}>Desdobramento</h3>
              <p className="small muted" style={{ margin: 0 }}>Escolha mais de {rule.marks[0]} números e veja todas as combinações simples entre eles (até 84).</p>
              <div className="field"><label htmlFor="w-chosen">Números escolhidos</label><input id="w-chosen" className="input" inputMode="numeric" value={chosen} onChange={(e) => setChosen(e.target.value)} /></div>
              <button type="button" className="btn btn--outline" disabled={busy} onClick={() => void run({ mode: "wheel", chosen: nums(chosen) })}>Desdobrar</button>
            </>
          )}
          {plusMsg && (
            <p className="demo-banner" role="status" style={{ margin: 0 }}>
              {plusMsg}. <Link href="/planos">Conhecer o Plus</Link>
            </p>
          )}
        </section>
      )}

      {result && (
        <section className="card stack" aria-live="polite" aria-labelledby="gen-res">
          <h2 id="gen-res" style={{ margin: 0 }}>Combinações</h2>
          {result.message && !result.entries && <p role="alert" style={{ margin: 0, color: "var(--c-danger)" }}>{result.message}</p>}
          {result.coverage && <p className="small" style={{ margin: 0 }}>{result.coverage}</p>}
          {result.entries && (
            <ol className="list" data-testid="generated">
              {result.entries.map((e, i) => (
                <li key={i} className="row" style={{ justifyContent: "space-between", padding: "8px 0" }}>
                  <span className="mono" style={{ overflowWrap: "anywhere" }}>{entryToText(e)}</span>
                  <Link className="btn btn--ghost" href={saveHref(modality, e)}>Salvar</Link>
                </li>
              ))}
            </ol>
          )}
          {result.notice && <p className="small muted" style={{ margin: 0 }}>{result.notice}</p>}
        </section>
      )}
    </div>
  );
}
