"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { postJson } from "@/lib/api";
import { formatBRL, formatDateTimeBR } from "@/domain/format";
import { StateView } from "@/components/StateView";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Data = Record<string, any>;
const pct = (v: number | null) => (v === null ? "—" : `${(v * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`);
const dt = (iso: string | null | undefined) => (iso ? formatDateTimeBR(iso) : "—");

export function AdminModule({ modulo }: { modulo: string }) {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [query, setQuery] = useState("");

  const load = useCallback(async (q = query) => {
    setError(null);
    const res = await fetch(`/api/admin/${modulo}${q ? `?${q}` : ""}`, { credentials: "same-origin" });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) { setError(body.message ?? "Não foi possível carregar"); return; }
    setData(body);
  }, [modulo, query]);

  useEffect(() => { void load(); }, [load]);

  async function act(body: Record<string, unknown>, done?: string) {
    const { status, data: r } = await postJson<Data>(`/api/admin/${modulo}`, body);
    setNotice(status === 200 ? done ?? "Feito." : r.message ?? (r.errors as string[] | undefined)?.join(" ") ?? "Não foi possível concluir");
    await load();
    return status === 200 ? r : null;
  }

  if (error) return <div className="card"><StateView kind="error" text={error} /></div>;
  if (!data) return <div className="card"><StateView kind="loading" /></div>;
  const props = { data, act, load, setQuery, query };
  return (
    <div className="stack" style={{ gap: 16 }}>
      {notice && <p className="demo-banner" role="status" style={{ margin: 0 }}>{notice}</p>}
      {modulo === "dashboard" && <Dashboard {...props} />}
      {modulo === "usuarios" && <Users {...props} />}
      {modulo === "assinaturas" && <Subs {...props} />}
      {modulo === "funil" && <Funnel {...props} />}
      {modulo === "bolao" && <Pools {...props} />}
      {modulo === "atendimento" && <Support {...props} />}
      {modulo === "resultados" && <Results {...props} />}
      {modulo === "custos" && <Costs {...props} />}
      {modulo === "configuracoes" && <SettingsPanel {...props} />}
      {modulo === "permissoes" && <Staff {...props} />}
    </div>
  );
}

type P = { data: Data; act: (b: Record<string, unknown>, done?: string) => Promise<Data | null>; load: (q?: string) => Promise<void>; setQuery: (q: string) => void; query: string };

function Table({ label, head, rows }: { label: string; head: string[]; rows: (React.ReactNode)[][] }) {
  if (!rows.length) return <p className="small muted" style={{ margin: 0 }}>Nada para mostrar.</p>;
  return (
    <div className="table-wrap" tabIndex={0} role="region" aria-label={label}>
      <table className="table">
        <thead><tr>{head.map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  const id = `h-${title.toLowerCase().normalize("NFD").replace(/[^\w]+/g, "-")}`;
  return <section className="card stack" aria-labelledby={id}><h2 id={id} style={{ margin: 0 }}>{title}</h2>{children}</section>;
}

function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return <div className="card" style={{ padding: 12 }}><div className="small muted">{label}</div><strong style={{ fontSize: "1.4rem" }}>{value}</strong></div>;
}

function FunnelTable({ funnel }: { funnel: Data[] }) {
  return <Table label="Funil de conversão" head={["Etapa", "Pessoas", "Base (etapa anterior)", "Taxa"]} rows={funnel.map((f) => [f.label, f.count, f.denominator ?? "—", pct(f.rate)])} />;
}

function Dashboard({ data }: P) {
  return (
    <>
      <div className="card-grid">
        <Stat label={`Usuários ativos (${data.period} dias)`} value={data.activeUsers} />
        <Stat label="Contas cadastradas" value={data.users} />
        <Stat label="Assinantes Plus" value={data.subscribers} />
        <Stat label="Fila de atendimento" value={`${data.support.waiting} aguardando · ${data.support.active} em atendimento`} />
        <Stat label="Fonte de resultados" value={data.source.ok ? (data.source.kind === "caixa" ? "Operando (Caixa via API pública)" : "Operando (fictícia)") : "Com falhas"} />
      </div>
      <Card title="Conversões (últimos 30 dias)"><FunnelTable funnel={data.funnel} /></Card>
    </>
  );
}

function Users({ data, act, load, setQuery }: P) {
  const [term, setTerm] = useState("");
  return (
    <Card title="Usuários">
      <form className="row" onSubmit={(e) => { e.preventDefault(); const q = term ? `q=${encodeURIComponent(term)}` : ""; setQuery(q); void load(q); }}>
        <label className="field" style={{ flex: "1 1 220px" }}>Buscar por nome ou final do WhatsApp<input className="input" value={term} onChange={(e) => setTerm(e.target.value)} /></label>
        <button className="btn btn--outline">Buscar</button>
      </form>
      <Table label="Usuários" head={["Nome", "ID", "WhatsApp", "Plano", "Consentimentos", "Equipe", "Sessões", "Ações"]}
        rows={data.users.map((u: Data) => [u.name, <code key="id" className="small">{u.id}</code>, u.phone, u.plan === "plus" ? "Plus" : "Free",
          `Termos ${u.consents.terms} · Marketing ${u.consents.marketing ? "sim" : "não"}`, u.staffRole ?? "—", u.sessions,
          data.canAct ? <button type="button" className="btn btn--ghost" onClick={() => void act({ action: "revogar_sessoes", userId: u.id }, "Sessões encerradas.")}>Encerrar sessões</button> : "—"])} />
      <p className="small muted" style={{ margin: 0 }}>Telefones mascarados. Ações ficam registradas na auditoria.</p>
      {data.canAct && <Recoveries data={data} act={act} />}
    </Card>
  );
}

/** Pedidos de quem perdeu o número antigo. Aprovar só depois de confirmar a identidade (docs/conta.md). */
function Recoveries({ data, act }: Pick<P, "data" | "act">) {
  return (
    <section className="stack" aria-labelledby="h-recuperacoes" style={{ gap: 8 }}>
      <h3 id="h-recuperacoes" style={{ margin: 0 }}>Pedidos de recuperação de acesso</h3>
      <p className="small muted" style={{ margin: 0 }}>Antes de aprovar, fale com a pessoa pelo número novo e confirme a identidade conforme o roteiro. Aprovar troca o número e encerra todas as sessões da conta.</p>
      <Table label="Pedidos de recuperação" head={["Conta", "Número atual", "Nome informado", "Número novo (verificado)", "Pedido em", "Ações"]}
        rows={data.recoveries.map((r: Data) => [r.accountName, r.oldPhone, r.nameGiven, r.newPhone, dt(r.createdAt),
          <span key="a" className="row" style={{ gap: 4 }}>
            <button type="button" className="btn btn--outline" onClick={() => void act({ action: "recuperacao_aprovar", id: r.id }, "Número trocado e sessões encerradas.")}>Aprovar</button>
            <button type="button" className="btn btn--ghost" onClick={() => void act({ action: "recuperacao_recusar", id: r.id }, "Pedido recusado.")}>Recusar</button>
          </span>])} />
    </section>
  );
}

function Subs({ data, act }: P) {
  return (
    <>
      <Card title="Assinaturas">
        <p className="small muted" style={{ margin: 0 }}>Status vem só de eventos verificados do provedor (simulado nesta fase). Não há edição manual de status.</p>
        <Table label="Assinaturas" head={["Referência", "Usuário", "Produto", "Status", "Fim do período", "Revisão"]}
          rows={data.subscriptions.map((s: Data) => [s.ref, s.user, s.product, s.statusLabel, dt(s.periodEnd), s.needsReview ? "Sim" : "—"])} />
        <button type="button" className="btn btn--outline" onClick={() => void act({ action: "reconciliar" }, "Reconciliação concluída.")}>Reconciliar agora</button>
      </Card>
      <Card title="Eventos recebidos">
        <Table label="Eventos de webhook" head={["Evento", "Tipo", "Resultado", "Recebido em"]} rows={data.events.map((e: Data) => [e.id, e.type, e.outcome, dt(e.receivedAt)])} />
      </Card>
    </>
  );
}

function Funnel({ data, load, setQuery }: P) {
  return (
    <Card title="Funil de conversão">
      <div className="chips" role="group" aria-label="Período">
        {[7, 30, 90].map((d) => <button key={d} type="button" className="chip" aria-pressed={data.period === d} onClick={() => { setQuery(`dias=${d}`); void load(`dias=${d}`); }}>{d} dias</button>)}
      </div>
      <FunnelTable funnel={data.funnel} />
      <p className="small muted" style={{ margin: 0 }}>Pessoas distintas por etapa no período; taxa = etapa ÷ etapa anterior. Instalação detectada não equivale a todas as instalações. Usuários ativos: {data.activeUsers}.</p>
      <Table label="Eventos no período" head={["Evento", "Ocorrências"]} rows={Object.entries(data.counts as Record<string, number>).map(([k, v]) => [k, v])} />
    </Card>
  );
}

const EMPTY_POOL = { modality: "mega-sena", title: "", contestNumber: 1, drawDate: "", availability: "disponivel", description: "" };

function Pools({ data, act }: P) {
  const [form, setForm] = useState<Data>(EMPTY_POOL);
  const [editing, setEditing] = useState<string | null>(null);
  const set = (k: string, v: unknown) => setForm({ ...form, [k]: v });
  async function save(e: React.FormEvent) {
    e.preventDefault();
    const r = await act(editing ? { action: "editar", id: editing, pool: form } : { action: "criar", pool: form }, editing ? "Bolão atualizado." : "Bolão criado como rascunho (não publicado).");
    if (r) { setForm(EMPTY_POOL); setEditing(null); }
  }
  return (
    <>
      <Card title="Bolões">
        <Table label="Bolões" head={["Título", "Concurso", "Sorteio", "Disponibilidade", "Situação", "Ações"]}
          rows={data.pools.map((p: Data) => [p.title, p.contestNumber, p.drawDate, p.availability, p.published ? "Publicado" : "Rascunho",
            <span key="a" className="row">
              <button type="button" className="btn btn--ghost" onClick={() => { setEditing(p.id); setForm({ modality: p.modality, title: p.title, contestNumber: p.contestNumber, drawDate: p.drawDate, availability: p.availability, description: p.description }); }}>Editar</button>
              <button type="button" className="btn btn--ghost" onClick={() => void act({ action: p.published ? "despublicar" : "publicar", id: p.id }, p.published ? "Despublicado." : "Publicado.")}>{p.published ? "Despublicar" : "Publicar"}</button>
            </span>])} />
        <p className="small muted" style={{ margin: 0 }}>Vitrine informativa: sem preço de cota e sem venda pelo app. Atendimento comercial depende da flag liberada após autorização jurídica.</p>
      </Card>
      <form className="card stack" onSubmit={save} aria-labelledby="pool-form">
        <h2 id="pool-form" style={{ margin: 0 }}>{editing ? "Editar bolão" : "Novo bolão"}</h2>
        <label className="field">Modalidade<select className="input" value={form.modality} onChange={(e) => set("modality", e.target.value)}>{data.modalities.map((m: Data) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
        <label className="field">Título<input className="input" value={form.title} onChange={(e) => set("title", e.target.value)} /></label>
        <div className="row">
          <label className="field" style={{ flex: "1 1 120px" }}>Concurso<input className="input" inputMode="numeric" value={form.contestNumber} onChange={(e) => set("contestNumber", Number(e.target.value) || 0)} /></label>
          <label className="field" style={{ flex: "1 1 160px" }}>Data do sorteio<input className="input" type="date" value={form.drawDate} onChange={(e) => set("drawDate", e.target.value)} /></label>
          <label className="field" style={{ flex: "1 1 160px" }}>Disponibilidade<select className="input" value={form.availability} onChange={(e) => set("availability", e.target.value)}><option value="disponivel">Disponível</option><option value="ultimas">Últimas vagas</option><option value="esgotado">Esgotado</option></select></label>
        </div>
        <label className="field">Descrição<textarea className="input" rows={3} value={form.description} onChange={(e) => set("description", e.target.value)} /></label>
        <div className="row"><button className="btn btn--primary">{editing ? "Salvar alterações" : "Criar rascunho"}</button>{editing && <button type="button" className="btn btn--ghost" onClick={() => { setEditing(null); setForm(EMPTY_POOL); }}>Cancelar</button>}</div>
      </form>
    </>
  );
}

function Support({ data, load }: P) {
  useEffect(() => { const t = setInterval(() => void load(), 5000); return () => clearInterval(t); }, [load]);
  return (
    <>
      <div className="card-grid">
        <Stat label="Aguardando" value={data.stats.waiting} />
        <Stat label="Em atendimento" value={data.stats.active} />
        <Stat label="1ª resposta (média)" value={data.stats.avgFirstResponseSec === null ? "—" : `${data.stats.avgFirstResponseSec} s`} />
        <Stat label="Transferências" value={data.stats.transfers} />
      </div>
      <Card title="Fila">
        <Table label="Fila de atendimento" head={["Cliente", "Bolão", "Estado", "Desde", "Não lidas", ""]}
          rows={data.queue.map((c: Data) => [c.userName, c.pool, `${c.stateLabel}${c.mine ? " (você)" : c.assigned ? "" : ""}`, dt(c.createdAt), c.unread, <Link key="l" href={`/chat/conversa/${c.id}`}>Abrir</Link>])} />
      </Card>
    </>
  );
}

function Results({ data, act }: P) {
  return (
    <Card title="Monitoramento dos resultados">
      {data.canReprocess && <button type="button" className="btn btn--primary" onClick={() => void act({ action: "buscar" }, "Busca concluída. Veja o resultado por modalidade abaixo.")}>Buscar resultados agora</button>}
      <Table label="Status por modalidade" head={["Modalidade", "Último concurso", "Status", "Última sincronização", "Rateios pendentes", "Execução", "Ações"]}
        rows={data.modalities.map((m: Data) => [m.name, m.latest, m.status, dt(m.lastSync), m.pendingPrizes, m.lastRun === "ok" ? (m.source === "caixa" ? "OK (Caixa)" : "OK (fictícia)") : m.errors.join("; "),
          data.canReprocess ? <span key="a" className="row">
            <button type="button" className="btn btn--ghost" onClick={async () => { const r = await act({ action: "reprocessar", modality: m.modality }); if (r) { /* resumo na faixa */ } }}>Reprocessar</button>
            <button type="button" className="btn btn--ghost" onClick={() => void act({ action: "notificar", modality: m.modality }, "Notificações enviadas (simulação). Reenviar não duplica.")}>Notificar</button>
          </span> : "—"])} />
      <p className="small muted" style={{ margin: 0 }}>Fonte: resultados oficiais da Caixa pela loteriascaixa-api (API pública; a Caixa bloqueia servidores de nuvem), buscados às 21h30, 22h30, 23h30, 8h e 12h (Brasília) (modalidade sem dados reais segue com a base fictícia). Números diferentes de um concurso já guardado não são sobrescritos: aparecem como erro para revisão. Reprocessar reconfere jogos sem duplicar prêmios; ações ficam na auditoria.</p>
      <Table label="Execuções recentes" head={["Quando", "Ação", "Modalidade", "Detalhes"]} rows={data.runs.map((r: Data) => [dt(r.at), r.action, r.entityId, JSON.stringify(r.details ?? {})])} />
    </Card>
  );
}

function Costs({ data }: P) {
  return (
    <Card title="Custos operacionais do mês">
      <Table label="Custos" head={["Serviço", "Uso", "Custo unitário", "Total", "Orçamento", "Alerta"]}
        rows={data.lines.map((l: Data) => [l.service, `${l.usage} ${l.unit}(s)`, formatBRL(l.unitCost), formatBRL(l.total), formatBRL(l.budget), l.alert ? "Acima de 80%" : "—"])} />
      <p className="small muted" style={{ margin: 0 }}>{data.note} Custos da plataforma, não controle financeiro de jogadores.</p>
    </Card>
  );
}

const WEEKDAYS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];

const b64url = (buf: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

/**
 * Chaves VAPID geradas NO NAVEGADOR de quem está no admin (WebCrypto, P-256). Nada é enviado ao
 * servidor: a pessoa copia e cola nas variáveis de ambiente da Vercel.
 */
function PushKeys({ push }: { push: { configured: boolean; devices: number } }) {
  const [keys, setKeys] = useState<{ pub: string; priv: string } | null>(null);
  async function generate() {
    const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
    const pub = b64url(await crypto.subtle.exportKey("raw", pair.publicKey));
    const jwk = await crypto.subtle.exportKey("jwk", pair.privateKey);
    setKeys({ pub, priv: jwk.d ?? "" });
  }
  return (
    <Card title="Avisos no aparelho (Web Push)">
      <p style={{ margin: 0 }}>{push.configured ? `Ativo. ${push.devices} aparelho(s) inscrito(s).` : "Desligado: faltam as chaves VAPID nas variáveis de ambiente. Enquanto isso, a entrega é simulada."}</p>
      {!push.configured && (
        <>
          <p className="small muted" style={{ margin: 0 }}>As chaves são geradas aqui no seu navegador e não passam pelo servidor nem por ninguém. Copie cada uma para a Vercel (Settings &gt; Environment Variables, ambiente Production) e faça um novo deploy.</p>
          {!keys ? <button type="button" className="btn btn--outline" onClick={() => void generate()}>Gerar chaves</button> : (
            <div className="stack" style={{ gap: 8 }}>
              <label className="field">VAPID_PUBLIC_KEY<input className="input" readOnly value={keys.pub} onFocus={(e) => e.target.select()} /></label>
              <label className="field">VAPID_PRIVATE_KEY (secreta: não envie para ninguém)<input className="input" readOnly value={keys.priv} onFocus={(e) => e.target.select()} /></label>
              <label className="field">VAPID_SUBJECT<input className="input" readOnly value="mailto:seu-email-de-contato" onFocus={(e) => e.target.select()} /></label>
              <p className="small muted" style={{ margin: 0 }}>Em VAPID_SUBJECT, troque pelo e-mail de contato do Juntaê. Ao sair desta página, as chaves somem daqui.</p>
            </div>
          )}
        </>
      )}
    </Card>
  );
}

const READY_LABEL: Record<string, string> = { ok: "Pronto", atencao: "Atenção", pendente: "Pendente" };

/** Chave de login gerada NO NAVEGADOR (48 bytes aleatórios). Nada é enviado ao servidor. */
function LoginKeyGenerator({ envVar, note }: { envVar: string; note?: string }) {
  const [value, setValue] = useState<string | null>(null);
  const generate = () => setValue(b64url(crypto.getRandomValues(new Uint8Array(48)).buffer));
  return !value ? <button type="button" className="btn btn--outline" onClick={generate}>Gerar {envVar}</button> : (
    <div className="stack" style={{ gap: 8 }}>
      <label className="field">{envVar} (secreto: não envie para ninguém)<input className="input" readOnly value={value} onFocus={(e) => e.target.select()} /></label>
      <p className="small muted" style={{ margin: 0 }}>Cole na Vercel (ambiente Production) e publique de novo.{note ? ` ${note}` : ""} Ao sair desta página, o valor some daqui.</p>
    </div>
  );
}

function Readiness({ items }: { items: Data[] }) {
  const pending = items.filter((i) => i.status !== "ok").length;

  return (
    <Card title="Prontidão do ambiente">
      <p style={{ margin: 0 }} data-testid="readiness-summary">{pending === 0 ? "Tudo configurado." : `${pending} item(ns) pedem atenção. Nenhum valor secreto é mostrado aqui.`}</p>
      <ul className="list" aria-label="Itens de configuração" data-testid="readiness-list">
        {items.map((i) => (
          <li key={i.key} className="stack" style={{ gap: 4, padding: "10px 0" }}>
            <span className="row" style={{ justifyContent: "space-between" }}><strong>{i.label}</strong><span className={`badge badge--${i.status === "ok" ? "ok" : i.status === "atencao" ? "provisional" : "pending"}`}>{READY_LABEL[i.status]}</span></span>
            <span className="small">{i.detail}</span>
            {i.who !== "—" && <span className="small muted">Quem resolve: {i.who}</span>}
          </li>
        ))}
      </ul>
      {items.filter((i) => i.status !== "ok" && i.envVar).map((i) => <LoginKeyGenerator key={i.key} envVar={i.envVar} note={i.generatorNote} />)}
    </Card>
  );
}

function SettingsPanel({ data, act }: P) {
  const [s, setS] = useState<Data>(data.settings);
  return (
    <>
      {data.readiness && <Readiness items={data.readiness} />}
      {data.push && <PushKeys push={data.push} />}
      <Card title="Flags">
        <Table label="Feature flags" head={["Flag", "Valor", "Controle"]} rows={data.flags.map((f: Data) => [f.key, f.value ? "Ligada" : "Desligada", f.locked ? "Travada até o gate externo" : "—"])} />
        <label className="row"><input type="checkbox" checked={s.adjustable.resultNotifications} onChange={(e) => setS({ ...s, adjustable: { ...s.adjustable, resultNotifications: e.target.checked } })} /> Notificações de resultado</label>
        <label className="row"><input type="checkbox" checked={s.adjustable.supportChat} onChange={(e) => setS({ ...s, adjustable: { ...s.adjustable, supportChat: e.target.checked } })} /> Atendimento por chat</label>
      </Card>
      <Card title="Horários de atendimento (Brasília)">
        <Table label="Horários" head={["Dia", "Abre", "Fecha"]} rows={s.operatingHours.map((w: Data, i: number) => [WEEKDAYS[w.weekday],
          <input key="o" className="input" aria-label={`${WEEKDAYS[w.weekday]} abre`} value={w.open} onChange={(e) => setS({ ...s, operatingHours: s.operatingHours.map((x: Data, j: number) => (j === i ? { ...x, open: e.target.value } : x)) })} />,
          <input key="c" className="input" aria-label={`${WEEKDAYS[w.weekday]} fecha`} value={w.close} onChange={(e) => setS({ ...s, operatingHours: s.operatingHours.map((x: Data, j: number) => (j === i ? { ...x, close: e.target.value } : x)) })} />])} />
      </Card>
      <Card title="Textos">
        <label className="field">Fora do horário<textarea className="input" rows={2} value={s.texts.outOfHours} onChange={(e) => setS({ ...s, texts: { ...s.texts, outOfHours: e.target.value } })} /></label>
        <label className="field">Saudação do atendimento<textarea className="input" rows={2} value={s.texts.supportGreeting} onChange={(e) => setS({ ...s, texts: { ...s.texts, supportGreeting: e.target.value } })} /></label>
        <button type="button" className="btn btn--primary" onClick={() => void act({ action: "salvar", settings: s }, "Configurações salvas e auditadas.")}>Salvar configurações</button>
      </Card>
      <Card title="Limites do contrato de planos">
        <p className="small" style={{ margin: 0 }}>Free: {data.limits.free.manualGames} jogos, {data.limits.free.scansPerMonth} leituras/mês, estatísticas de {data.limits.free.statsWindowContests} concursos. Plus: jogos ilimitados, {data.limits.plus.scansPerMonth} leituras/mês. Alteração exige mudança de contrato e deploy.</p>
      </Card>
      <Card title="Alterações recentes">
        <Table label="Auditoria de configurações" head={["Quando", "Quem", "Ação"]} rows={data.audit.map((a: Data) => [dt(a.at), a.actor, a.action])} />
      </Card>
    </>
  );
}

function Staff({ data, act }: P) {
  const [userId, setUserId] = useState("");
  const [role, setRole] = useState("attendant");
  return (
    <>
      <Card title="Equipe">
        <Table label="Equipe" head={["Nome", "Papel", "Situação", "Autenticador", "Concedido em", ""]}
          rows={data.staff.map((m: Data) => [m.owner ? `${m.name} (proprietário)` : m.name, m.roleLabel, m.active ? "Ativo" : "Removido", m.mfa ? "Cadastrado" : "Pendente", dt(m.grantedAt),
            <span key="a" className="chips">
              {m.active && !m.owner && <button type="button" className="btn btn--ghost" onClick={() => void act({ action: "revogar", userId: m.userId }, "Acesso removido e sessões encerradas.")}>Remover</button>}
              {data.isOwner && m.mfa && <button type="button" className="btn btn--ghost" onClick={() => void act({ action: "mfa_zerar", userId: m.userId }, "Autenticador zerado. A pessoa cadastra um novo no próximo acesso.")}>Zerar autenticador</button>}
            </span>])} />
      </Card>
      <form className="card stack" onSubmit={(e) => { e.preventDefault(); void act({ action: "conceder", userId, role }, "Papel concedido."); }} aria-labelledby="grant">
        <h2 id="grant" style={{ margin: 0 }}>Conceder papel</h2>
        <label className="field">ID do usuário (veja em Usuários)<input className="input" value={userId} onChange={(e) => setUserId(e.target.value)} /></label>
        <label className="field">Papel<select className="input" value={role} onChange={(e) => setRole(e.target.value)}>{data.roles.map((r: Data) => <option key={r.id} value={r.id}>{r.label}</option>)}</select></label>
        <button className="btn btn--primary">Conceder</button>
      </form>
      <Card title="Auditoria">
        <Table label="Auditoria" head={["Quando", "Quem", "Ação", "Alvo"]} rows={data.audit.map((a: Data) => [dt(a.at), a.actor, a.action, `${a.entity}:${a.entityId}`])} />
      </Card>
    </>
  );
}
