"use client";

import { useCallback, useEffect, useState } from "react";
import { postJson } from "@/lib/api";
import { MODALITY_LIST, type ModalityId } from "@/domain/modalities";
import { formatDateTimeBR } from "@/domain/format";

type Data = {
  prefs: { enabled: boolean; modalities: ModalityId[] };
  outbox: { key: string; title: string; body: string; url: string; at: string }[];
  available: boolean; delivery: "webpush" | "simulada"; pushPublicKey: string | null; devices: number;
};
type DeviceState = "unsupported" | "needs-install" | "denied" | "off" | "on";

function b64urlToBytes(s: string): Uint8Array<ArrayBuffer> {
  const pad = "=".repeat((4 - (s.length % 4)) % 4);
  const raw = atob((s + pad).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

async function currentSubscription(): Promise<PushSubscription | null> {
  if (!("serviceWorker" in navigator)) return null;
  const reg = await navigator.serviceWorker.getRegistration();
  return reg ? reg.pushManager.getSubscription() : null;
}

/** Estado dos avisos NESTE aparelho (o servidor não tem como saber). */
async function deviceState(): Promise<DeviceState> {
  if (typeof window === "undefined" || !("serviceWorker" in navigator) || !("Notification" in window)) {
    const ios = /iPhone|iPad/.test(navigator.userAgent);
    return ios ? "needs-install" : "unsupported";
  }
  if (!("PushManager" in window)) return /iPhone|iPad/.test(navigator.userAgent) ? "needs-install" : "unsupported";
  if (Notification.permission === "denied") return "denied";
  return (await currentSubscription()) ? "on" : "off";
}

const DEVICE_TEXT: Record<DeviceState, string> = {
  unsupported: "Este navegador não recebe avisos. Os avisos ficam na lista abaixo.",
  "needs-install": "No iPhone, instale o Juntaê na tela de início (Compartilhar > Adicionar à Tela de Início) para receber avisos.",
  denied: "Os avisos estão bloqueados nas permissões do navegador para este site.",
  off: "Este aparelho ainda não recebe avisos. Salve com a opção marcada para ativar.",
  on: "Este aparelho recebe avisos.",
};

/** Notificações de resultado (opt-in). Web Push quando as chaves VAPID estão configuradas; senão, entrega simulada. */
export function NotificationsCard() {
  const [d, setD] = useState<Data | null | "guest">(null);
  const [device, setDevice] = useState<DeviceState | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/notificacoes", { credentials: "same-origin" });
      const data = r.status === 401 ? "guest" : ((await r.json()) as Data);
      setD(data);
      if (data !== "guest" && data.pushPublicKey) setDevice(await deviceState().catch(() => "unsupported" as const));
    } catch { setD("guest"); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  if (d === null || d === "guest") return null;
  const toggle = (id: ModalityId) => setD({ ...d, prefs: { ...d.prefs, modalities: d.prefs.modalities.includes(id) ? d.prefs.modalities.filter((m) => m !== id) : [...d.prefs.modalities, id] } });

  /** Liga ou desliga o push neste aparelho conforme a preferência salva. */
  async function syncDevice(enabled: boolean, key: string): Promise<string | null> {
    const state = await deviceState();
    if (state === "unsupported" || state === "needs-install") return null;
    if (!enabled) {
      const sub = await currentSubscription();
      if (sub) { await postJson("/api/notificacoes/aparelho", { action: "remover", endpoint: sub.endpoint }); await sub.unsubscribe(); }
      return null;
    }
    if (state === "denied") return DEVICE_TEXT.denied;
    if (Notification.permission !== "granted" && (await Notification.requestPermission()) !== "granted") return "Sem permissão do navegador, os avisos ficam só na lista abaixo.";
    const reg = await navigator.serviceWorker.ready;
    const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64urlToBytes(key) }));
    const { status, data } = await postJson<{ message?: string }>("/api/notificacoes/aparelho", { action: "inscrever", subscription: sub.toJSON() });
    return status === 200 ? null : data.message ?? "Não foi possível ativar os avisos neste aparelho.";
  }

  async function save() {
    if (d === null || d === "guest") return;
    setBusy(true); setMsg(null);
    try {
      const { status, data } = await postJson<{ prefs: Data["prefs"] }>("/api/notificacoes", d.prefs);
      if (status !== 200) { setMsg("Não foi possível salvar."); return; }
      const problem = d.pushPublicKey ? await syncDevice(data.prefs.enabled, d.pushPublicKey).catch(() => "Não foi possível ativar os avisos neste aparelho.") : null;
      setMsg(problem ?? "Preferências salvas.");
      await load();
    } finally { setBusy(false); }
  }

  async function test() {
    setBusy(true);
    const { status, data } = await postJson<{ message?: string; sent?: number }>("/api/notificacoes/teste", {});
    setMsg(status === 200 ? (data.sent ? "Aviso de teste enviado. Ele deve aparecer em alguns segundos." : "Nenhum aparelho inscrito recebeu o teste.") : data.message ?? "Não foi possível enviar o teste.");
    setBusy(false);
  }

  return (
    <section className="card card--highlight stack" aria-labelledby="notif" data-testid="notifications-card">
      <h2 id="notif" className="row" style={{ margin: 0 }}>
        <span className="card__badge" aria-hidden="true">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" /></svg>
        </span>
        Notificações de resultados
      </h2>
      {!d.available && <p className="small muted" style={{ margin: 0 }}>Notificações pausadas pela equipe no momento.</p>}
      <label className="row"><input type="checkbox" checked={d.prefs.enabled} onChange={(e) => { setMsg(null); setD({ ...d, prefs: { ...d.prefs, enabled: e.target.checked } }); }} /> Quero ser avisado quando um resultado for publicado</label>
      <fieldset className="field" disabled={!d.prefs.enabled}>
        <legend className="small">Modalidades</legend>
        <div className="chips chips--wrap">
          {MODALITY_LIST.map((m) => (
            <label key={m.id} className="chip"><input type="checkbox" checked={d.prefs.modalities.includes(m.id)} onChange={() => { setMsg(null); toggle(m.id); }} /> {m.name}</label>
          ))}
        </div>
      </fieldset>
      <button type="button" className="btn btn--accent" disabled={busy} onClick={() => void save()}>Salvar preferências</button>
      {msg && <p className="small" role="status" style={{ margin: 0 }}>{msg}</p>}
      {d.pushPublicKey && device && <p className="small" data-testid="push-device" style={{ margin: 0 }}>{DEVICE_TEXT[device]}</p>}
      {d.pushPublicKey && device === "on" && <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => void test()}>Enviar aviso de teste</button>}
      <p className="small muted" style={{ margin: 0 }}>
        Só avisos de resultado, sem publicidade.{d.delivery === "simulada" ? " Entrega simulada neste ambiente: os avisos aparecem abaixo." : " Os avisos também ficam listados abaixo."}
      </p>
      {d.outbox.length > 0 && (
        <ul className="list" aria-label="Avisos recebidos">
          {d.outbox.slice(0, 5).map((o) => <li key={o.key} style={{ padding: "6px 0" }}><strong>{o.title}</strong> · <span className="small">{o.body}</span> <span className="small muted">({formatDateTimeBR(o.at)})</span></li>)}
        </ul>
      )}
    </section>
  );
}
