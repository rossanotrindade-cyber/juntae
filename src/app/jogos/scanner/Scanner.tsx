"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BET_RULES } from "@/domain/bet-rules";
import { validateGame } from "@/domain/games";
import { MODALITY_IDS, type ModalityId } from "@/domain/modalities";
import { newGameId, saveGame } from "@/lib/games-client";
import { StateView } from "@/components/StateView";
import type { ContestOption } from "../conferir/Checker";

type Usage = { plan: "free" | "plus"; scans: { used: number; limit: number } };
type Reading = { modality: ModalityId; numbers: (number | null)[]; warnings: string[]; needsReview: boolean };

const PICK_MODALITIES = MODALITY_IDS.filter((id) => { const r = BET_RULES[id].rule; return r.kind === "pick" && !r.clovers && !r.extra; });

export function Scanner({ contests, names }: { contests: Record<string, ContestOption[]>; names: Record<string, string> }) {
  const router = useRouter();
  const [usage, setUsage] = useState<Usage | null | "guest">(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reading, setReading] = useState<Reading | null>(null);
  const [modality, setModality] = useState<ModalityId>("mega-sena");
  const [values, setValues] = useState<string[]>([]);
  const [contest, setContest] = useState(0);
  const [count, setCount] = useState(1);
  const [errors, setErrors] = useState<string[]>([]);
  const camRef = useRef<HTMLInputElement>(null);
  const galRef = useRef<HTMLInputElement>(null);

  async function loadUsage() {
    const res = await fetch("/api/uso", { credentials: "same-origin" });
    if (res.status === 401) setUsage("guest");
    else if (res.ok) setUsage((await res.json()) as Usage);
  }
  useEffect(() => { void loadUsage(); }, []);

  async function upload(file: File) {
    setError(null); setReading(null); setErrors([]);
    setBusy(true);
    const form = new FormData();
    form.append("imagem", file);
    try {
      const res = await fetch("/api/scanner", { method: "POST", body: form, credentials: "same-origin", headers: { "idempotency-key": crypto.randomUUID() } });
      const data = (await res.json()) as { reading?: Reading; message?: string; used?: number; limit?: number };
      if (res.ok && data.reading) {
        const r = data.reading;
        setReading(r); setModality(r.modality);
        setValues(r.numbers.map((n) => (n === null ? "" : String(n))));
        setContest(contests[r.modality]![0]!.number);
      } else setError(data.message ?? "Não foi possível ler a imagem");
    } catch {
      setError("Sem conexão. Nada foi descontado da sua cota.");
    } finally {
      setBusy(false);
      void loadUsage();
    }
  }

  function changeModality(m: ModalityId) {
    setModality(m); setContest(contests[m]![0]!.number);
    const rule = BET_RULES[m].rule;
    if (rule.kind === "pick" && values.length < rule.marks[0]) setValues([...values, ...Array(rule.marks[0] - values.length).fill("")]);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const empty = values.filter((v) => v.trim() === "").length;
    const game = { id: newGameId(), modality, entry: { kind: "pick" as const, numbers: values.filter((v) => v.trim() !== "").map(Number) }, firstContest: contest, contestsCount: count };
    const errs = [...(empty ? [`Preencha ${empty === 1 ? "o número ilegível" : `os ${empty} números ilegíveis`} conferindo o comprovante`] : []), ...validateGame(game)];
    setErrors(errs);
    if (errs.length) return;
    const r = await saveGame(game, "scanner");
    if (r.ok) router.push("/jogos?salvo=1");
    else setErrors(r.errors ?? [r.message]);
  }

  if (usage === null) return <div className="card"><StateView kind="loading" /></div>;
  if (usage === "guest") {
    return (
      <div className="card">
        <StateView kind="empty" title="Entre para ler comprovantes" text="A leitura usa sua cota mensal, por isso precisa de conta verificada."
          action={<Link className="btn btn--primary" href="/entrar?proximo=/jogos/scanner">Entrar ou criar conta</Link>} />
      </div>
    );
  }
  const left = usage.scans.limit - usage.scans.used;

  return (
    <div className="stack" style={{ gap: 16 }}>
      <section className="card stack" aria-labelledby="enviar">
        <div className="card__head" style={{ marginBottom: 0 }}>
          <h2 id="enviar" style={{ margin: 0 }}>Enviar imagem</h2>
          <span className="badge badge--off" data-testid="scan-usage">{usage.scans.used} de {usage.scans.limit} leituras no mês</span>
        </div>
        <p className="small muted" style={{ margin: 0 }}>JPG, PNG ou WebP até 8 MB. A imagem é lida e descartada; não fica guardada. Falhas técnicas não contam na cota.</p>
        {left <= 0 ? (
          <p className="demo-banner" role="alert" style={{ margin: 0 }}>
            Você usou todas as leituras deste mês. {usage.plan === "free" ? "Cadastre o jogo manualmente ou conheça o Plus." : "A cota renova no dia 1º."}
          </p>
        ) : (
          <div className="row">
            <button type="button" className="btn btn--primary" disabled={busy} onClick={() => camRef.current?.click()}>Tirar foto</button>
            <button type="button" className="btn btn--outline" disabled={busy} onClick={() => galRef.current?.click()}>Escolher da galeria</button>
          </div>
        )}
        <input ref={camRef} type="file" accept="image/*" capture="environment" hidden aria-label="Foto do comprovante" onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); e.target.value = ""; }} />
        <input ref={galRef} type="file" accept="image/jpeg,image/png,image/webp" hidden aria-label="Imagem do comprovante" data-testid="scanner-file" onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); e.target.value = ""; }} />
        {busy && <StateView kind="loading" title="Lendo comprovante" />}
        {error && <p className="demo-banner" role="alert" style={{ margin: 0, background: "var(--c-danger-bg)", color: "var(--c-danger)" }}>{error}</p>}
        <Link href="/jogos/novo" className="small">Prefiro cadastrar manualmente</Link>
      </section>

      {reading && (
        <form className="card stack" onSubmit={save} noValidate aria-labelledby="revisar">
          <h2 id="revisar" style={{ margin: 0 }}>Revise antes de salvar</h2>
          {reading.warnings.map((w) => <p key={w} className="small" role="note" style={{ margin: 0 }}>{w}</p>)}
          <div className="field">
            <label htmlFor="scan-mod">Modalidade</label>
            <select id="scan-mod" className="input" value={modality} onChange={(e) => changeModality(e.target.value as ModalityId)}>
              {PICK_MODALITIES.map((id) => <option key={id} value={id}>{names[id]}</option>)}
            </select>
          </div>
          <fieldset className="field">
            <legend>Números lidos (campos vazios não ficaram legíveis)</legend>
            <div className="num-inputs">
              {values.map((v, i) => (
                <input key={i} className="input" inputMode="numeric" value={v} aria-label={`Número ${i + 1}${v === "" ? " (ilegível, preencha)" : ""}`} aria-invalid={v === "" || undefined}
                  onChange={(e) => setValues(values.map((x, j) => (j === i ? e.target.value.replace(/\D/g, "").slice(0, 3) : x)))} />
              ))}
            </div>
            <div className="row">
              <button type="button" className="btn btn--ghost" onClick={() => setValues([...values, ""])}>Adicionar número</button>
              {values.length > 1 && <button type="button" className="btn btn--ghost" onClick={() => setValues(values.slice(0, -1))}>Remover último</button>}
            </div>
          </fieldset>
          <div className="row" style={{ alignItems: "flex-end" }}>
            <div className="field" style={{ flex: "1 1 200px" }}>
              <label htmlFor="scan-contest">Concurso inicial</label>
              <select id="scan-contest" className="input" value={contest} onChange={(e) => setContest(Number(e.target.value))}>
                {contests[modality]!.map((c) => <option key={c.number} value={c.number}>{c.label}</option>)}
              </select>
            </div>
            <div className="field" style={{ flex: "1 1 140px" }}>
              <label htmlFor="scan-count">Teimosinha (concursos)</label>
              <select id="scan-count" className="input" value={count} onChange={(e) => setCount(Number(e.target.value))}>
                {Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
              </select>
            </div>
          </div>
          {errors.length > 0 && (
            <ul className="demo-banner" role="alert" style={{ background: "var(--c-danger-bg)", color: "var(--c-danger)", display: "block", paddingLeft: 28, margin: 0 }}>
              {errors.map((e) => <li key={e}>{e}</li>)}
            </ul>
          )}
          <button className="btn btn--primary">Salvar jogo</button>
        </form>
      )}
    </div>
  );
}
