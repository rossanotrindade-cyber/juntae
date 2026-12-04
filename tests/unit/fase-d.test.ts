import { describe, expect, it } from "vitest";
import { can, MODULE_PERMISSION, StaffDirectory, type StaffRole } from "@/server/admin/staff";
import { ChatService, cleanText, type Actor } from "@/server/chat/service";
import { SubscriptionService, signBody, type WebhookEvent } from "@/server/billing/subscriptions";
import { NotificationService } from "@/server/push/notifications";
import { AnalyticsStore, sanitizeProps } from "@/server/analytics/events";
import { DEFAULT_HOURS, SettingsStore, supportAvailability } from "@/server/admin/settings";
import { PoolStore, validatePool } from "@/server/admin/pools";
import { costReport } from "@/server/admin/costs";

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2]);
const user: Actor = { userId: "u1", agent: false, supervisor: false };
const a1: Actor = { userId: "ag1", agent: true, supervisor: false };
const a2: Actor = { userId: "ag2", agent: true, supervisor: false };
const sup: Actor = { userId: "sup", agent: true, supervisor: true };

describe("permissões da equipe", () => {
  it("mínimo privilégio por papel", () => {
    const allowed = (r: StaffRole) => Object.keys(MODULE_PERMISSION).filter((m) => can(r, MODULE_PERMISSION[m]!));
    expect(allowed("admin")).toHaveLength(10);
    expect(allowed("attendant")).toEqual(["atendimento"]);
    expect(allowed("results_operator")).toEqual(["resultados"]);
    expect(allowed("supervisor")).toEqual(["dashboard", "usuarios", "funil", "bolao", "atendimento"]);
    expect(can(null, "dashboard.view")).toBe(false);
    expect(can("supervisor", "users.act")).toBe(false);
  });
  it("revogar desativa o acesso", () => {
    const d = new StaffDirectory();
    d.grant("x", "admin", "seed");
    expect(d.roleOf("x")).toBe("admin");
    d.revoke("x");
    expect(d.roleOf("x")).toBeNull();
  });
});

describe("atendimento", () => {
  const open = (s: ChatService) => s.open({ id: "u1", name: "Ana" }, "demo", "Olá", null);
  it("retoma a conversa aberta em vez de duplicar", () => {
    const s = new ChatService();
    expect(open(s).id).toBe(open(s).id);
  });
  it("fila dupla: só um vencedor, mesmo com tentativas concorrentes", async () => {
    const s = new ChatService();
    const c = open(s);
    const r = await Promise.all([a1, a2, sup].map((a) => Promise.resolve().then(() => s.claim(c.id, a))));
    expect(r.filter((x) => x.ok)).toHaveLength(1);
    expect(r.filter((x) => !x.ok).every((x) => !x.ok && x.code === "already_claimed")).toBe(true);
    expect(s.claim(c.id, user)).toMatchObject({ ok: false });
  });
  it("acesso: cliente alheio e atendente não designado não leem nem escrevem", () => {
    const s = new ChatService();
    const c = open(s);
    s.claim(c.id, a1);
    expect(s.canView(c, { userId: "u2", agent: false, supervisor: false })).toBe(false);
    expect(s.canView(c, a2)).toBe(false);
    expect(s.canView(c, sup)).toBe(true);
    expect(s.post(c.id, a2, "oi")).toMatchObject({ ok: false });
    expect(s.post(c.id, sup, "oi")).toMatchObject({ ok: false, code: "forbidden" });
    expect(s.post(c.id, a1, "Olá!")).toMatchObject({ ok: true });
    expect(s.post(c.id, user, "x".repeat(2001))).toMatchObject({ ok: false, code: "too_long" });
  });
  it("texto puro e anexos validados e privados", () => {
    const s = new ChatService();
    const c = open(s);
    expect(cleanText("<b>oi</b>\u0007")).toBe("<b>oi</b>");
    expect(s.attach(c.id, user, new TextEncoder().encode("<svg onload=1>"))).toMatchObject({ ok: false, code: "unsupported_type" });
    expect(s.attach(c.id, user, new Uint8Array(5 * 1024 * 1024 + 1))).toMatchObject({ ok: false, code: "too_large" });
    const r = s.attach(c.id, user, PNG);
    expect(r.ok).toBe(true);
    const id = r.ok ? r.message.attachmentId! : "";
    expect(s.attachment(c.id, id, user)?.mime).toBe("image/png");
    expect(s.attachment(c.id, id, { userId: "u2", agent: false, supervisor: false })).toBeNull();
  });
  it("transferência com trilha; encerramento bloqueia novas mensagens", () => {
    const s = new ChatService();
    const c = open(s);
    s.claim(c.id, a1);
    expect(s.transfer(c.id, a2, "ag2", true)).toMatchObject({ ok: false, code: "forbidden" });
    expect(s.transfer(c.id, a1, "nao-e-atendente", false)).toMatchObject({ ok: false });
    expect(s.transfer(c.id, a1, "ag2", true)).toMatchObject({ ok: true });
    expect(s.get(c.id)!.agentId).toBe("ag2");
    expect(s.events.map((e) => e.kind)).toEqual(["aberta", "assumida", "transferida"]);
    s.close(c.id, user);
    expect(s.post(c.id, user, "oi")).toMatchObject({ ok: false, code: "closed" });
    expect(s.stats()).toMatchObject({ closed: 1, transfers: 1 });
  });
});

describe("assinatura (webhook mock)", () => {
  const SECRET = "s";
  function setup(start = Date.parse("2026-12-04T12:00:00Z")) {
    let now = start;
    const plans: Record<string, string> = {};
    const svc = new SubscriptionService(() => now, (u, p) => { plans[u] = p; });
    const ck = svc.startCheckout("u1", "monthly");
    let n = 0;
    const send = (type: WebhookEvent["type"], over: Partial<Omit<WebhookEvent, "data">> & { data?: Partial<WebhookEvent["data"]> } = {}) => {
      const ev = { id: over.id ?? `evt_${++n}`, type, occurredAt: over.occurredAt ?? new Date(now).toISOString(), data: { checkoutRef: ck.ref, subscriptionRef: "sub_1", product: ck.product, amount: 19.9, currency: "BRL", ...(over.data ?? {}) } };
      const raw = JSON.stringify(ev);
      return { raw, r: svc.process(raw, signBody(SECRET, raw), SECRET) };
    };
    return { svc, ck, send, plans, tick: (ms: number) => { now += ms; } };
  }
  it("assinatura inválida e checkout desconhecido são recusados; checkout sozinho não libera", () => {
    const { svc, plans } = setup();
    expect(svc.process("{}", "0".repeat(64), SECRET)).toMatchObject({ ok: false, code: "invalid_signature" });
    expect(plans.u1).toBeUndefined();
    const raw = JSON.stringify({ id: "e", type: "payment.approved", occurredAt: new Date().toISOString(), data: { checkoutRef: "ck_x", subscriptionRef: "s", product: "juntae-plus-mensal", amount: 19.9, currency: "BRL" } });
    expect(svc.process(raw, signBody(SECRET, raw), SECRET)).toMatchObject({ ok: false, code: "unknown_checkout" });
  });
  it("aprovação ativa Plus; duplicado não duplica; mesmo id com conteúdo diferente é recusado", () => {
    const { svc, send, plans } = setup();
    const first = send("payment.approved", { id: "evt_a" });
    expect(first.r).toMatchObject({ ok: true, outcome: "applied" });
    expect(plans.u1).toBe("plus");
    const end = svc.forUser("u1")!.periodEnd;
    expect(svc.process(first.raw, signBody(SECRET, first.raw), SECRET)).toMatchObject({ ok: true, outcome: "duplicate" });
    expect(svc.forUser("u1")!.periodEnd).toBe(end);
    expect(send("payment.approved", { id: "evt_a", data: { amount: 19.9, periodEnd: "2030-01-01T00:00:00Z" } }).r).toMatchObject({ ok: false, code: "event_id_conflict" });
  });
  it("valor, moeda ou produto divergentes não liberam", () => {
    const { send, plans } = setup();
    expect(send("payment.approved", { data: { amount: 1 } }).r).toMatchObject({ ok: false, code: "product_mismatch" });
    expect(send("payment.approved", { data: { currency: "USD" } }).r).toMatchObject({ ok: false });
    expect(send("payment.approved", { data: { product: "juntae-plus-anual", amount: 119.9 } }).r).toMatchObject({ ok: false });
    expect(plans.u1).toBeUndefined();
  });
  it("cancelamento mantém até o fim do período; reconciliação expira depois", () => {
    const { svc, send, plans, tick } = setup();
    send("payment.approved");
    tick(1000);
    send("subscription.canceled");
    expect(svc.forUser("u1")!.status).toBe("canceled");
    expect(plans.u1).toBe("plus");
    tick(32 * 86_400_000);
    svc.reconcile();
    expect(svc.forUser("u1")!.status).toBe("expired");
    expect(plans.u1).toBe("free");
  });
  it("fora de ordem: aprovação antiga não reativa cancelamento; reembolso é terminal e vai para revisão", () => {
    const { svc, send, plans, tick } = setup();
    send("payment.approved");
    tick(5000);
    send("subscription.canceled");
    expect(send("subscription.renewed", { occurredAt: new Date(Date.parse("2026-12-04T12:00:01Z")).toISOString() }).r).toMatchObject({ outcome: "stale_ignored" });
    expect(svc.forUser("u1")!.status).toBe("canceled");
    send("payment.refunded");
    expect(svc.forUser("u1")).toMatchObject({ status: "refunded", needsReview: true });
    expect(plans.u1).toBe("free");
    tick(1000);
    expect(send("subscription.renewed").r).toMatchObject({ outcome: "stale_ignored" });
    expect(plans.u1).toBe("free");
  });
  it("renovação estende o período a partir do fim atual", () => {
    const { svc, send, tick } = setup();
    send("payment.approved");
    const end1 = Date.parse(svc.forUser("u1")!.periodEnd!);
    tick(20 * 86_400_000);
    send("subscription.renewed");
    expect(Date.parse(svc.forUser("u1")!.periodEnd!)).toBeGreaterThan(end1 + 27 * 86_400_000);
  });
});

describe("notificações, métricas, configurações, bolões e custos", () => {
  it("notificação só para quem optou e sem duplicar", () => {
    const n = new NotificationService();
    n.setPrefs("u1", { enabled: true, modalities: ["mega-sena"] });
    n.setPrefs("u2", { enabled: false, modalities: ["mega-sena"] });
    n.setPrefs("u3", { enabled: true, modalities: ["quina"] });
    expect(n.notifyPublished("mega-sena", "Mega-Sena", 10)).toBe(1);
    expect(n.notifyPublished("mega-sena", "Mega-Sena", 10)).toBe(0);
    expect(n.notifyPublished("mega-sena", "Mega-Sena", 11)).toBe(1);
    expect(n.outbox("u1")).toHaveLength(2);
    expect(n.outbox("u2")).toHaveLength(0);
  });
  it("métricas sem dados pessoais e funil com denominador", () => {
    expect(sanitizeProps({ phone: "11999", numbers: "1,2", modality: "mega-sena", billing: "x y" })).toEqual({ modality: "mega-sena" });
    const a = new AnalyticsStore(() => 1000);
    ["a:1", "a:2", "u:1", "u:2"].forEach((x) => a.track("visita", x));
    a.track("cadastro_verificado", "u:1"); a.track("cadastro_verificado", "u:2");
    a.track("plus_visualizado", "u:1"); a.track("plus_visualizado", "u:1");
    expect(a.track("primeiro_ocr_valido", "u:1", undefined, { once: true })).toBe(true);
    expect(a.track("primeiro_ocr_valido", "u:1", undefined, { once: true })).toBe(false);
    const f = a.funnel(0, 2000);
    expect(f.slice(0, 3).map((x) => [x.count, x.denominator])).toEqual([[4, null], [2, 4], [1, 2]]);
    expect(f[1]!.rate).toBe(0.5);
    expect(a.activeUsers(0, 2000)).toBe(2);
  });
  it("horário de atendimento em Brasília com previsão", () => {
    expect(supportAvailability(DEFAULT_HOURS, new Date("2026-12-04T15:00:00Z"))).toEqual({ open: true, next: null }); // sexta 12h
    expect(supportAvailability(DEFAULT_HOURS, new Date("2026-12-05T20:00:00Z"))).toEqual({ open: false, next: "segunda às 09:00" }); // sábado 17h
    expect(supportAvailability(DEFAULT_HOURS, new Date("2026-12-04T10:00:00Z"))).toEqual({ open: false, next: "hoje às 09:00" }); // sexta 7h
    expect(new SettingsStore().update({ operatingHours: [{ weekday: 1, open: "19:00", close: "09:00" }] })).toMatchObject({ ok: false });
  });
  it("flags de gate ficam travadas", () => {
    const f = new SettingsStore().flags();
    expect(f.filter((x) => x.locked).map((x) => x.key).sort()).toEqual(["bolaoCommercial", "phase2", "realCheckout", "realOcr", "realOtp", "realResults"]);
  });
  it("bolão: sem preço de cota nem promessa; rascunho não aparece publicamente", () => {
    expect(validatePool({ modality: "mega-sena", title: "Bolão", contestNumber: 1, drawDate: "2026-12-05", availability: "disponivel", description: "Cota por R$ 10, ganhe já" })).toContain("Sem preço de cota nem promessa de ganho no texto");
    const s = new PoolStore();
    const r = s.create({ modality: "quina", title: "Bolão Quina teste", contestNumber: 5, drawDate: "2026-12-10", availability: "ultimas", description: "Exemplo" });
    expect(r.ok && s.get(r.pool.id)).toBeUndefined();
    if (r.ok) { s.setPublished(r.pool.id, true); expect(s.get(r.pool.id)?.title).toBe("Bolão Quina teste"); }
  });
  it("custos com alerta de orçamento", () => {
    const lines = costReport({ ocr: 20_000, otp: 10, push: 0 });
    expect(lines[0]).toMatchObject({ total: 150, alert: true, demo: true });
    expect(lines[1]).toMatchObject({ total: 2.5, alert: false });
  });
});
