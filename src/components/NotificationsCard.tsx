"use client";

import { useEffect, useState } from "react";
import { postJson } from "@/lib/api";
import { MODALITY_LIST, type ModalityId } from "@/domain/modalities";
import { formatDateTimeBR } from "@/domain/format";

type Data = { prefs: { enabled: boolean; modalities: ModalityId[] }; outbox: { key: string; title: string; body: string; url: string; at: string }[]; available: boolean };

/** Notificações de resultado (opt-in). Entrega simulada nesta fase; Web Push real após validação em aparelhos. */
export function NotificationsCard() {
  const [d, setD] = useState<Data | null | "guest">(null);
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    fetch("/api/notificacoes", { credentials: "same-origin" }).then(async (r) => setD(r.status === 401 ? "guest" : ((await r.json()) as Data))).catch(() => setD("guest"));
  }, []);
  if (d === null || d === "guest") return null;
  const toggle = (id: ModalityId) => setD({ ...d, prefs: { ...d.prefs, modalities: d.prefs.modalities.includes(id) ? d.prefs.modalities.filter((m) => m !== id) : [...d.prefs.modalities, id] } });
  async function save() {
    const { data } = await postJson<{ prefs: Data["prefs"] }>("/api/notificacoes", d === null || d === "guest" ? {} : d.prefs);
    if (d && d !== "guest") setD({ ...d, prefs: data.prefs });
    setSaved(true);
  }
  return (
    <section className="card stack" aria-labelledby="notif">
      <h2 id="notif" style={{ margin: 0 }}>Notificações de resultados</h2>
      {!d.available && <p className="small muted" style={{ margin: 0 }}>Notificações pausadas pela equipe no momento.</p>}
      <label className="row"><input type="checkbox" checked={d.prefs.enabled} onChange={(e) => { setSaved(false); setD({ ...d, prefs: { ...d.prefs, enabled: e.target.checked } }); }} /> Quero ser avisado quando um resultado for publicado</label>
      <fieldset className="field" disabled={!d.prefs.enabled}>
        <legend className="small">Modalidades</legend>
        <div className="chips chips--wrap">
          {MODALITY_LIST.map((m) => (
            <label key={m.id} className="chip"><input type="checkbox" checked={d.prefs.modalities.includes(m.id)} onChange={() => { setSaved(false); toggle(m.id); }} /> {m.name}</label>
          ))}
        </div>
      </fieldset>
      <button type="button" className="btn btn--outline" onClick={() => void save()}>Salvar preferências</button>
      {saved && <p className="small" role="status" style={{ margin: 0 }}>Preferências salvas.</p>}
      <p className="small muted" style={{ margin: 0 }}>Só avisos de resultado, sem publicidade. Entrega simulada neste ambiente: os avisos aparecem abaixo.</p>
      {d.outbox.length > 0 && (
        <ul className="list" aria-label="Avisos recebidos">
          {d.outbox.slice(0, 5).map((o) => <li key={o.key} style={{ padding: "6px 0" }}><strong>{o.title}</strong> · <span className="small">{o.body}</span> <span className="small muted">({formatDateTimeBR(o.at)})</span></li>)}
        </ul>
      )}
    </section>
  );
}
