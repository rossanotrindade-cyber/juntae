"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { BET_RULES } from "@/domain/bet-rules";
import { validateEntry, type GameEntry } from "@/domain/checking";
import { MODALITY_IDS, MONTHS_PT, type ModalityId } from "@/domain/modalities";
import { formatBRL } from "@/domain/format";
import { postJson } from "@/lib/api";
import { newGameId, saveGame } from "@/lib/games-client";

export interface ContestOption { number: number; label: string }

type ApiAward = { tierId: string; label: string; combinations: number; amount: number | null };
type ApiCheck = { contest: number; status: string; statusLabel: string; matched: Record<string, (number | string)[]> | null; awards: ApiAward[] };
type ApiResponse = { statusLabel?: string; checks?: ApiCheck[]; errors?: string[]; message?: string; notice?: string };

const parseNumbers = (s: string) => s.split(/[\s,;.-]+/).filter(Boolean).map(Number);
const OUTCOMES = [{ v: "1", l: "Coluna 1" }, { v: "X", l: "Empate" }, { v: "2", l: "Coluna 2" }] as const;

export function Checker({ contests, names, mode = "check" }: { contests: Record<string, ContestOption[]>; names: Record<string, string>; mode?: "check" | "save" }) {
  const params = useSearchParams();
  const router = useRouter();
  const initial = params.get("modalidade");
  const [modality, setModality] = useState<ModalityId>((MODALITY_IDS as readonly string[]).includes(initial ?? "") ? (initial as ModalityId) : "mega-sena");
  const rule = BET_RULES[modality].rule;
  const [numbers, setNumbers] = useState(params.get("numeros")?.replace(/,/g, " ") ?? "");
  const [clovers, setClovers] = useState(params.get("trevos")?.replace(/,/g, " ") ?? "");
  const [team, setTeam] = useState("");
  const [month, setMonth] = useState("");
  const [columns, setColumns] = useState<string[]>(Array(7).fill(""));
  const [ticket, setTicket] = useState("");
  const [picks, setPicks] = useState<string[][]>(Array.from({ length: 14 }, () => []));
  const [contest, setContest] = useState<number>(contests[modality]![0]!.number);
  const [count, setCount] = useState(1);
  const [errors, setErrors] = useState<string[]>([]);
  const [result, setResult] = useState<ApiResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [needsLogin, setNeedsLogin] = useState(false);

  function changeModality(m: ModalityId) {
    setModality(m); setContest(contests[m]![0]!.number); setErrors([]); setResult(null);
  }

  const entry: GameEntry = useMemo(() => {
    switch (rule.kind) {
      case "pick": return {
        kind: "pick", numbers: parseNumbers(numbers),
        ...(rule.clovers ? { clovers: parseNumbers(clovers) } : {}),
        ...(rule.extra?.kind === "team" ? { team: Number(team) || undefined } : {}),
        ...(rule.extra?.kind === "month" ? { month: Number(month) || undefined } : {}),
      };
      case "columns": return { kind: "columns", columns: columns.map(parseNumbers) };
      case "ticket": return { kind: "ticket", ticket: ticket.trim() };
      case "matches": return { kind: "matches", picks: picks as ("1" | "X" | "2")[][] };
    }
  }, [rule, numbers, clovers, team, month, columns, ticket, picks]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const errs = validateEntry(modality, entry);
    setErrors(errs); setResult(null);
    if (errs.length) return;
    setBusy(true);
    if (mode === "save") {
      const r = await saveGame({ id: newGameId(), modality, entry, firstContest: contest, contestsCount: count }, "manual");
      setBusy(false);
      if (r.ok) { router.push("/jogos?salvo=1"); return; }
      if (r.status === 401) setNeedsLogin(true);
      setErrors(r.errors ?? [r.message]);
      return;
    }
    try {
      const { status, data } = await postJson<ApiResponse>("/api/conferir", { modality, entry, firstContest: contest, contestsCount: count });
      if (status !== 200) setErrors(data.errors ?? [data.message ?? "Não foi possível conferir"]);
      else setResult(data);
    } catch {
      setErrors(["Sem conexão. Tente novamente."]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack" style={{ gap: 16 }}>
      <form className="card stack" style={{ gap: 14 }} onSubmit={submit} noValidate>
        <div className="field">
          <label htmlFor="mod">Modalidade</label>
          <select id="mod" className="input" value={modality} onChange={(e) => changeModality(e.target.value as ModalityId)}>
            {MODALITY_IDS.map((id) => <option key={id} value={id}>{names[id]}</option>)}
          </select>
        </div>

        {rule.kind === "pick" && (
          <>
            <div className="field">
              <label htmlFor="nums">Números marcados</label>
              <input id="nums" className="input" inputMode="numeric" value={numbers} onChange={(e) => setNumbers(e.target.value)} aria-describedby="nums-help" />
              <span id="nums-help" className="small muted">
                {rule.marks[0] === rule.marks[1] ? `Exatamente ${rule.marks[0]}` : `De ${rule.marks[0]} a ${rule.marks[1]}`} números entre {rule.min} e {rule.max}, separados por espaço ou vírgula.
              </span>
            </div>
            {rule.clovers && (
              <div className="field">
                <label htmlFor="trevos">Trevos</label>
                <input id="trevos" className="input" inputMode="numeric" value={clovers} onChange={(e) => setClovers(e.target.value)} aria-describedby="trevos-help" />
                <span id="trevos-help" className="small muted">De {rule.clovers.marks[0]} a {rule.clovers.marks[1]} trevos entre 1 e 6.</span>
              </div>
            )}
            {rule.extra?.kind === "team" && (
              <div className="field">
                <label htmlFor="team">Time do Coração</label>
                <select id="team" className="input" value={team} onChange={(e) => setTeam(e.target.value)}>
                  <option value="">Escolha</option>
                  {Array.from({ length: 80 }, (_, i) => <option key={i} value={i + 1}>Clube Fictício nº {i + 1}</option>)}
                </select>
              </div>
            )}
            {rule.extra?.kind === "month" && (
              <div className="field">
                <label htmlFor="month">Mês de Sorte</label>
                <select id="month" className="input" value={month} onChange={(e) => setMonth(e.target.value)}>
                  <option value="">Escolha</option>
                  {MONTHS_PT.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
                </select>
              </div>
            )}
          </>
        )}

        {rule.kind === "columns" && (
          <fieldset className="field">
            <legend>Algarismos por coluna (de {rule.digitsPerColumn[0]} a {rule.digitsPerColumn[1]}, separados por espaço)</legend>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(90px, 1fr))", gap: 8 }}>
              {columns.map((c, i) => (
                <label key={i} className="field small">
                  Coluna {i + 1}
                  <input className="input" inputMode="numeric" value={c} onChange={(e) => setColumns(columns.map((x, j) => (j === i ? e.target.value : x)))} />
                </label>
              ))}
            </div>
          </fieldset>
        )}

        {rule.kind === "ticket" && (
          <div className="field">
            <label htmlFor="ticket">Número do bilhete</label>
            <input id="ticket" className="input" inputMode="numeric" maxLength={5} value={ticket} onChange={(e) => setTicket(e.target.value.replace(/\D/g, ""))} aria-describedby="ticket-help" />
            <span id="ticket-help" className="small muted">5 algarismos. Nesta fase conferimos os 5 prêmios principais.</span>
          </div>
        )}

        {rule.kind === "matches" && (
          <fieldset className="field">
            <legend>Palpites nas 14 partidas (marque 1, 2 ou 3 opções por partida)</legend>
            <ol className="stack" style={{ listStyle: "none", padding: 0, margin: 0 }}>
              {picks.map((p, i) => (
                <li key={i} className="row" style={{ justifyContent: "space-between" }}>
                  <span id={`match-${i}`}>Partida {i + 1}</span>
                  <span className="picks" role="group" aria-labelledby={`match-${i}`}>
                    {OUTCOMES.map((o) => (
                      <label key={o.v} title={o.l}>
                        <input type="checkbox" checked={p.includes(o.v)} aria-label={`Partida ${i + 1}: ${o.l}`}
                          onChange={(e) => setPicks(picks.map((x, j) => (j !== i ? x : e.target.checked ? [...x, o.v] : x.filter((y) => y !== o.v))))} />
                        {o.v}
                      </label>
                    ))}
                  </span>
                </li>
              ))}
            </ol>
          </fieldset>
        )}

        <div className="row" style={{ alignItems: "flex-end" }}>
          <div className="field" style={{ flex: "1 1 200px" }}>
            <label htmlFor="contest">Concurso inicial</label>
            <select id="contest" className="input" value={contest} onChange={(e) => setContest(Number(e.target.value))}>
              {contests[modality]!.map((c) => <option key={c.number} value={c.number}>{c.label}</option>)}
            </select>
          </div>
          <div className="field" style={{ flex: "1 1 140px" }}>
            <label htmlFor="count">Teimosinha (concursos)</label>
            <select id="count" className="input" value={count} onChange={(e) => setCount(Number(e.target.value))}>
              {Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
            </select>
          </div>
        </div>

        {errors.length > 0 && (
          <ul className="demo-banner" role="alert" style={{ background: "var(--c-danger-bg)", color: "var(--c-danger)", display: "block", paddingLeft: 28 }}>
            {errors.map((e) => <li key={e}>{e}</li>)}
          </ul>
        )}
        {needsLogin && (
          <Link className="btn btn--outline" href={`/entrar?proximo=${encodeURIComponent("/jogos/novo")}`}>Entrar ou criar conta</Link>
        )}
        <button className="btn btn--primary" disabled={busy}>
          {mode === "save" ? (busy ? "Salvando…" : "Salvar jogo") : busy ? "Conferindo…" : "Conferir"}
        </button>
      </form>

      {result?.checks && (
        <section className="card stack" aria-live="polite" aria-labelledby="resultado">
          <h2 id="resultado" style={{ margin: 0 }}>Resultado: {result.statusLabel}</h2>
          <ul className="list">
            {result.checks.map((c) => (
              <li key={c.contest} style={{ padding: "10px 0" }}>
                <div className="row" style={{ justifyContent: "space-between" }}>
                  <strong>Concurso {c.contest}</strong>
                  <span className={`badge ${badgeFor(c.status)}`}>{c.statusLabel}</span>
                </div>
                {c.matched && <p className="small muted" style={{ margin: "4px 0 0" }}>{describeMatched(c.matched)}</p>}
                {c.awards.map((a) => (
                  <p key={a.tierId} className="small" style={{ margin: "4px 0 0" }}>
                    {a.label}{a.combinations > 1 ? ` × ${a.combinations}` : ""} · {a.amount === null ? "valor após o rateio" : `${formatBRL(a.amount)} (fictício)`}
                  </p>
                ))}
              </li>
            ))}
          </ul>
          <p className="small muted" style={{ margin: 0 }}>{result.notice}</p>
        </section>
      )}
    </div>
  );
}

function badgeFor(status: string) {
  return status === "premio-identificado" ? "badge--ok" : status === "conferido-sem-premio" ? "badge--off" : "badge--pending";
}

function describeMatched(m: Record<string, (number | string)[]>) {
  const labels: Record<string, string> = { dezenas: "Acertos", sorteio1: "1º sorteio", sorteio2: "2º sorteio", trevos: "Trevos", colunas: "Colunas certas", partidas: "Partidas certas", bilhetes: "Bilhete", time: "Time", mes: "Mês" };
  const parts = Object.entries(m).map(([k, v]) => `${labels[k] ?? k}: ${v.length ? v.join(", ") : "nenhum"}`);
  return parts.join(" · ");
}
