/**
 * Suíte de contrato da persistência (Fase E): as mesmas regras valem em memória, no PGlite e num
 * Postgres real (TEST_POSTGRES_URL). É o que garante que o app se comporta igual com o banco.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Game } from "@/domain/games";
import { AUTH_POLICY, LEGAL_VERSIONS } from "@/server/auth/policy";
import { signBody, type WebhookEvent } from "@/server/billing/subscriptions";
import type { Actor } from "@/server/chat/service";
import { deleteAccount, exportData } from "@/server/account";
import { deliver, MockPushSender } from "@/server/push/webpush";
import { allBackends, type Services } from "../support/backends";

const megaGame = (id: string, numbers = [1, 2, 3, 4, 5, 6]): Game => ({ id, modality: "mega-sena", entry: { kind: "pick", numbers }, firstContest: 100, contestsCount: 1 });
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2]);
let phoneSeq = 0;
const nextPhone = () => { const n = String(10000000 + ++phoneSeq).slice(-8); return { input: `(11) 9${n}`, e164: `+55119${n}` }; };

async function signUp(s: Services, name = "Ana Souza", opts: { marketing?: boolean } = {}) {
  const p = nextPhone();
  const st = await s.auth.start(p.input, `10.0.0.${phoneSeq % 250}`);
  if (!st.ok) throw new Error(st.message);
  const v = await s.auth.verify(p.input, s.delivery.outbox.get(p.e164)!);
  if (!v.ok || v.kind !== "signup") throw new Error("esperava cadastro");
  const r = await s.auth.completeSignup({ ticket: v.ticket, name, adult: true, termsVersion: LEGAL_VERSIONS.terms, privacyVersion: LEGAL_VERSIONS.privacy, marketingOptIn: opts.marketing });
  if (!r.ok) throw new Error(r.message);
  return { ...r, phone: p };
}

for (const backend of allBackends()) {
  describe(`persistência — ${backend.name}`, () => {
    let s: Services;
    beforeAll(() => backend.setup(), 60_000);
    afterAll(() => backend.teardown());
    beforeEach(async () => { s = await backend.fresh(); });

    /* ------------------------------------------------- conta do titular --- */
    describe("conta do titular (LGPD, aparelhos, número)", () => {
      async function loginAgain(s: Services, phone: { input: string; e164: string }, ua = "Mozilla/5.0 (iPhone) Safari/604.1") {
        s.clock.tick(AUTH_POLICY.otp.resendCooldownMs);
        await s.auth.start(phone.input, "2.2.2.2");
        const v = await s.auth.verify(phone.input, s.delivery.outbox.get(phone.e164)!, ua);
        if (!v.ok || v.kind !== "session") throw new Error("esperava sessão");
        return v.token;
      }

      it("corrige nome e muda consentimento de marketing com prova registrada", async () => {
        const { profile } = await signUp(s, "Ana Souza", { marketing: true });
        expect(await s.auth.updateName(profile.id, "<b>")).toMatchObject({ code: "invalid_name" });
        expect((await s.auth.updateName(profile.id, "  Ana   Souza Lima ")).ok).toBe(true);
        await s.auth.setMarketing(profile.id, false);
        expect(await s.auth.getProfile(profile.id)).toMatchObject({ name: "Ana Souza Lima", marketingConsent: { granted: false } });
        const hist = await s.auth.consentHistory(profile.id);
        expect(hist.filter((h) => h.kind === "marketing").at(-1)).toMatchObject({ granted: false });
        expect(hist.map((h) => h.kind)).toEqual(expect.arrayContaining(["adult", "terms", "privacy"]));
      });

      it("lista aparelhos e desconecta só o escolhido, só do próprio dono", async () => {
        const a = await signUp(s, "Ana Souza");
        const tokenB = await loginAgain(s, a.phone);
        const devices = await s.auth.devices(a.profile.id);
        expect(devices).toHaveLength(2);
        expect(devices.map((d) => d.device)).toContain("Safari em iPhone/iPad");
        const famA = await s.auth.currentFamily(a.token);
        const famB = await s.auth.currentFamily(tokenB);
        const other = await signUp(s, "Bruno Lima");
        expect(await s.auth.revokeDevice(other.profile.id, famB!)).toBe(false);
        expect(await s.auth.revokeDevice(a.profile.id, famB!)).toBe(true);
        expect((await s.auth.authenticate(tokenB)).ok).toBe(false);
        expect((await s.auth.authenticate(a.token)).ok).toBe(true);
        expect((await s.auth.devices(a.profile.id)).map((d) => d.id)).toEqual([famA]);
      });

      it("troca de número: código no número novo, recusa número de outra conta e encerra as sessões", async () => {
        const a = await signUp(s, "Ana Souza");
        const b = await signUp(s, "Bruno Lima");
        expect(await s.auth.startPhoneChange(a.profile.id, b.phone.input, "3.3.3.3")).toMatchObject({ code: "phone_taken" });
        expect(await s.auth.startPhoneChange(a.profile.id, a.phone.input, "3.3.3.3")).toMatchObject({ code: "same_phone" });
        const fresh = nextPhone();
        expect((await s.auth.startPhoneChange(a.profile.id, fresh.input, "3.3.3.3")).ok).toBe(true);
        const code = s.delivery.outbox.get(fresh.e164)!;
        expect(await s.auth.confirmPhoneChange(a.profile.id, fresh.input, code === "000000" ? "111111" : "000000")).toMatchObject({ code: "wrong_code" });
        const r = await s.auth.confirmPhoneChange(a.profile.id, fresh.input, code);
        expect(r.ok).toBe(true);
        if (!r.ok) return;
        expect(r.profile.phoneE164).toBe(fresh.e164);
        expect((await s.auth.authenticate(a.token)).ok).toBe(false);
        expect((await s.auth.authenticate(r.token)).ok).toBe(true);
        // o número antigo ficou livre: entrar com ele leva a um cadastro novo, não à conta da Ana
        s.clock.tick(AUTH_POLICY.otp.resendCooldownMs);
        await s.auth.start(a.phone.input, "3.3.3.3");
        expect(await s.auth.verify(a.phone.input, s.delivery.outbox.get(a.phone.e164)!)).toMatchObject({ ok: true, kind: "signup" });
        expect((await s.auth.consentHistory(a.profile.id)).some((h) => h.kind === "phone_change")).toBe(true);
      });

      it("duas contas disputando o mesmo número: só uma leva", async () => {
        const a = await signUp(s, "Ana Souza");
        const b = await signUp(s, "Bruno Lima");
        const target = nextPhone();
        const r = await Promise.all([s.auth.repo.changePhone(a.profile.id, target.e164, s.clock.now), s.auth.repo.changePhone(b.profile.id, target.e164, s.clock.now)]);
        expect(r.filter(Boolean)).toHaveLength(1);
      });

      it("recuperação: pedido com número novo verificado, sem revelar cadastro, decidido uma única vez", async () => {
        const a = await signUp(s, "Ana Souza");
        const newPhone = nextPhone();
        const ask = async (old: string, name = "Ana Souza") => {
          s.clock.tick(AUTH_POLICY.otp.resendCooldownMs);
          await s.auth.start(newPhone.input, "4.4.4.4");
          return s.auth.requestRecovery({ oldPhone: old, newPhone: newPhone.input, code: s.delivery.outbox.get(newPhone.e164)!, name });
        };
        expect(await ask(nextPhone().input)).toEqual({ ok: true }); // número sem conta: mesma resposta
        expect(await s.auth.listRecoveries("pending")).toHaveLength(0);
        expect(await ask(a.phone.input)).toEqual({ ok: true });
        expect(await ask(a.phone.input)).toEqual({ ok: true }); // repetido: continua um só pendente
        const pending = await s.auth.listRecoveries("pending");
        expect(pending).toHaveLength(1);
        expect(pending[0]).toMatchObject({ userId: a.profile.id, newPhone: newPhone.e164, nameGiven: "Ana Souza" });
        expect((await s.auth.getProfile(a.profile.id))!.phoneE164).toBe(a.phone.e164); // nada muda antes da equipe
        const decisions = await Promise.all([s.auth.decideRecovery(pending[0]!.id, true, "user:x"), s.auth.decideRecovery(pending[0]!.id, true, "user:y")]);
        expect(decisions.filter((d) => d.ok)).toHaveLength(1);
        expect((await s.auth.getProfile(a.profile.id))!.phoneE164).toBe(newPhone.e164);
        expect((await s.auth.authenticate(a.token)).ok).toBe(false);
        expect(await s.auth.listRecoveries("pending")).toHaveLength(0);
      });

      it("exportação traz os dados do titular; exclusão apaga tudo e libera o número", async () => {
        const a = await signUp(s, "Ana Souza");
        const u = a.profile.id;
        await s.games.save(u, "free", megaGame("jogo-ana-01"));
        await s.quota.reserve(u, "free", "chave-ana1");
        const c = await s.chat.open({ id: u, name: "Ana Souza" }, "demo-ms-1", "Olá", null);
        await s.push.setPrefs(u, { enabled: true, modalities: ["mega-sena"] });
        await s.analytics.track("cadastro_verificado", `u:${u}`, undefined, { once: true });
        const data = await exportData(a.profile, s);
        expect(data.perfil).toMatchObject({ nome: "Ana Souza", whatsapp: a.phone.e164 });
        expect(data.jogos).toHaveLength(1);
        expect(data.atendimento[0]!.mensagens[0]).toMatchObject({ autor: "sistema", texto: "Olá" });
        expect(data.leituras.usadasNoMes).toBe(1);

        expect(await deleteAccount(a.profile, "excluir", s)).toMatchObject({ ok: false, code: "confirmation_required" });
        await s.staff.grant(u, "attendant", "teste");
        expect(await deleteAccount(a.profile, "EXCLUIR", s)).toMatchObject({ ok: false, code: "staff_member" });
        await s.staff.revoke(u);
        if (s.sql) await s.sql.query("delete from staff_members where auth_id = $1", [u]);

        expect(await deleteAccount(a.profile, "EXCLUIR", s)).toEqual({ ok: true });
        expect(await s.auth.getProfile(u)).toBeNull();
        expect((await s.auth.authenticate(a.token)).ok).toBe(false);
        expect(await s.games.list(u)).toHaveLength(0);
        expect(await s.quota.used(u)).toBe(0);
        expect(await s.chat.listForUser(u)).toHaveLength(0);
        expect(await s.chat.repo.getConversation(c.id)).toBeNull();
        expect((await s.push.getPrefs(u)).enabled).toBe(false);
        const from = s.clock.now - 1000, to = s.clock.now + 1000;
        expect((await s.analytics.counts(from, to)).cadastro_verificado).toBe(1); // total preservado, sem vínculo
        if (s.sql) expect(await s.sql.query("select 1 from analytics_events where actor = $1", [`u:${u}`])).toHaveLength(0);
        // o número fica livre para um cadastro novo
        s.clock.tick(AUTH_POLICY.otp.resendCooldownMs);
        await s.auth.start(a.phone.input, "5.5.5.5");
        expect(await s.auth.verify(a.phone.input, s.delivery.outbox.get(a.phone.e164)!)).toMatchObject({ ok: true, kind: "signup" });
      });

      it("assinatura vigente bloqueia a exclusão", async () => {
        const a = await signUp(s, "Ana Souza");
        const ck = await s.subs.startCheckout(a.profile.id, "monthly");
        const ev = { id: "evt_del_1", type: "payment.approved", occurredAt: new Date(s.clock.now).toISOString(), data: { checkoutRef: ck.ref, subscriptionRef: `sub_${ck.ref}`, product: ck.product, amount: 19.9, currency: "BRL" } };
        const raw = JSON.stringify(ev);
        expect((await s.subs.process(raw, signBody("seg", raw), "seg")).ok).toBe(true);
        expect(await deleteAccount(a.profile, "EXCLUIR", s)).toMatchObject({ ok: false, code: "active_subscription" });
        expect(await s.auth.getProfile(a.profile.id)).not.toBeNull();
      });
    });

    /* ------------------------------------------------------------- auth --- */
    describe("autenticação", () => {
      it("cadastro completo; código, ticket e token nunca ficam em claro", async () => {
        const r = await signUp(s, "Ana Souza", { marketing: true });
        expect(r.profile).toMatchObject({ name: "Ana Souza", phoneE164: r.phone.e164, plan: "free", marketingConsent: { granted: true } });
        expect((await s.auth.authenticate(r.token)).ok).toBe(true);
        expect(await s.auth.getProfile(r.profile.id)).toMatchObject({ name: "Ana Souza" });
        if (s.sql) {
          const dump = JSON.stringify(await s.sql.query("select * from auth_sessions")) + JSON.stringify(await s.sql.query("select * from auth_otps"));
          expect(dump).not.toContain(r.token);
          const consents = await s.sql.query<{ kind: string }>("select kind from consent_events where profile_id = $1 order by kind", [r.profile.id]);
          expect(consents.map((c) => c.kind)).toEqual(["adult", "marketing", "privacy", "terms"]);
        }
      });

      it("erros de formulário não consomem o ticket; ticket é de uso único", async () => {
        const p = nextPhone();
        await s.auth.start(p.input, "1.1.1.1");
        const v = await s.auth.verify(p.input, s.delivery.outbox.get(p.e164)!) as { ticket: string };
        const base = { ticket: v.ticket, name: "Bia", adult: true, termsVersion: LEGAL_VERSIONS.terms, privacyVersion: LEGAL_VERSIONS.privacy };
        expect(await s.auth.completeSignup({ ...base, adult: false })).toMatchObject({ code: "not_adult" });
        expect(await s.auth.completeSignup({ ...base, termsVersion: "velha" })).toMatchObject({ code: "terms_required" });
        expect((await s.auth.completeSignup(base)).ok).toBe(true);
        expect(await s.auth.completeSignup(base)).toMatchObject({ code: "invalid_ticket" });
      });

      it("código: tentativas limitadas, expiração e uso único", async () => {
        const p = nextPhone();
        await s.auth.start(p.input, "1.1.1.1");
        const code = s.delivery.outbox.get(p.e164)!;
        const wrong = code === "000000" ? "111111" : "000000";
        for (let i = 0; i < AUTH_POLICY.otp.maxAttempts; i++) expect(await s.auth.verify(p.input, wrong)).toMatchObject({ code: "wrong_code" });
        expect(await s.auth.verify(p.input, code)).toMatchObject({ code: "too_many_attempts" });
        s.clock.tick(AUTH_POLICY.otp.resendCooldownMs);
        await s.auth.start(p.input, "1.1.1.1");
        s.clock.tick(AUTH_POLICY.otp.ttlMs + 1);
        expect(await s.auth.verify(p.input, s.delivery.outbox.get(p.e164)!)).toMatchObject({ code: "expired" });
        await s.auth.start(p.input, "1.1.1.1");
        const fresh = s.delivery.outbox.get(p.e164)!;
        expect((await s.auth.verify(p.input, fresh)).ok).toBe(true);
        expect(await s.auth.verify(p.input, fresh)).toMatchObject({ code: "no_code" });
      });

      it("tentativas paralelas com código errado não escapam do limite", async () => {
        const p = nextPhone();
        await s.auth.start(p.input, "1.1.1.1");
        const code = s.delivery.outbox.get(p.e164)!;
        const wrong = code === "000000" ? "111111" : "000000";
        await Promise.all(Array.from({ length: 12 }, () => s.auth.verify(p.input, wrong)));
        expect((await s.auth.verify(p.input, code)).ok).toBe(false);
      });

      it("rate limit: cooldown, por telefone e por IP", async () => {
        const p = nextPhone();
        await s.auth.start(p.input, "2.2.2.2");
        expect(await s.auth.start(p.input, "2.2.2.2")).toMatchObject({ code: "cooldown" });
        for (let i = 1; i < AUTH_POLICY.otp.maxSendsPerPhonePerHour; i++) {
          s.clock.tick(AUTH_POLICY.otp.resendCooldownMs);
          expect((await s.auth.start(p.input, `9.9.9.${i}`)).ok).toBe(true);
        }
        s.clock.tick(AUTH_POLICY.otp.resendCooldownMs);
        expect(await s.auth.start(p.input, "8.8.8.8")).toMatchObject({ code: "rate_limited" });
        for (let i = 0; i < AUTH_POLICY.otp.maxSendsPerIpPerHour; i++) await s.auth.start(nextPhone().input, "6.6.6.6");
        expect(await s.auth.start(nextPhone().input, "6.6.6.6")).toMatchObject({ code: "rate_limited" });
        expect(await s.auth.otpSentCount()).toBeGreaterThan(AUTH_POLICY.otp.maxSendsPerIpPerHour);
      });

      it("login em outro aparelho; rotação e detecção de reuso revogam a família", async () => {
        const r = await signUp(s);
        s.clock.tick(AUTH_POLICY.otp.resendCooldownMs);
        await s.auth.start(r.phone.input, "3.3.3.3");
        const v = await s.auth.verify(r.phone.input, s.delivery.outbox.get(r.phone.e164)!);
        expect(v.ok && v.kind).toBe("session");
        expect(await s.auth.activeSessions(r.profile.id)).toBe(2);
        s.clock.tick(AUTH_POLICY.session.rotateAfterMs + 1);
        const a = await s.auth.authenticate(r.token);
        const rotated = (a as { rotatedToken?: string }).rotatedToken!;
        expect(rotated).toBeTruthy();
        expect((await s.auth.authenticate(rotated)).ok).toBe(true);
        expect(await s.auth.peek(r.token)).toBeNull();
        expect(await s.auth.authenticate(r.token)).toMatchObject({ code: "session_reuse" });
        expect(await s.auth.authenticate(rotated)).toMatchObject({ code: "invalid_session" });
      });

      it("inatividade expira; logout e logoutAll revogam", async () => {
        const r = await signUp(s);
        s.clock.tick(AUTH_POLICY.session.idleTtlMs + 1);
        expect(await s.auth.authenticate(r.token)).toMatchObject({ code: "session_expired" });
        s.clock.tick(AUTH_POLICY.otp.resendCooldownMs);
        await s.auth.start(r.phone.input, "4.4.4.4");
        const v = await s.auth.verify(r.phone.input, s.delivery.outbox.get(r.phone.e164)!) as { token: string };
        expect((await s.auth.peek(v.token))?.id).toBe(r.profile.id);
        await s.auth.logout(v.token);
        expect((await s.auth.authenticate(v.token)).ok).toBe(false);
        s.clock.tick(AUTH_POLICY.otp.resendCooldownMs);
        await s.auth.start(r.phone.input, "4.4.4.4");
        const v2 = await s.auth.verify(r.phone.input, s.delivery.outbox.get(r.phone.e164)!) as { token: string };
        await s.auth.logoutAll(r.profile.id);
        expect((await s.auth.authenticate(v2.token)).ok).toBe(false);
        expect(await s.auth.authenticate(undefined)).toMatchObject({ code: "no_session" });
        expect(await s.auth.authenticate(r.phone.e164)).toMatchObject({ code: "invalid_session" });
      });
    });

    /* ------------------------------------------------------- jogos e cota --- */
    describe("jogos e cota", () => {
      it("Free: 5 registros sem números; 6º bloqueado; excluir libera; posse e validação", async () => {
        const { profile: u } = await signUp(s);
        const { profile: other } = await signUp(s, "Outra Pessoa");
        for (let i = 0; i < 5; i++) expect((await s.games.save(u.id, "free", megaGame(`game000${i}`))).ok).toBe(true);
        expect((await s.games.list(u.id))[0]!.game).toBeUndefined();
        expect(await s.games.save(u.id, "free", megaGame("game0005"))).toMatchObject({ ok: false, code: "limit_reached", count: 5, limit: 5 });
        expect(await s.games.save(other.id, "plus", megaGame("game0001"))).toMatchObject({ ok: false, code: "conflict" });
        expect(await s.games.remove(other.id, "game0001")).toBe(false);
        expect(await s.games.remove(u.id, "game0001")).toBe(true);
        expect((await s.games.save(u.id, "free", megaGame("game0005"))).ok).toBe(true);
        expect(await s.games.save(u.id, "plus", megaGame("game0009", [1, 2, 3]))).toMatchObject({ code: "invalid_game" });
        expect(await s.games.save(u.id, "plus", megaGame("x"))).toMatchObject({ code: "invalid_game" });
      });

      it("Plus guarda backup; downgrade mantém tudo e bloqueia novas inclusões", async () => {
        const { profile: u } = await signUp(s);
        for (let i = 0; i < 7; i++) await s.games.save(u.id, "plus", megaGame(`plus000${i}`));
        expect((await s.games.list(u.id))[0]!.game?.entry).toBeDefined();
        expect(await s.games.save(u.id, "free", megaGame("plus0099"))).toMatchObject({ ok: false, code: "limit_reached" });
        expect(await s.games.count(u.id)).toBe(7);
        expect((await s.games.save(u.id, "free", megaGame("plus0001", [7, 8, 9, 10, 11, 12]))).ok).toBe(true);
      });

      it("inclusões concorrentes do Free não passam de 5", async () => {
        const { profile: u } = await signUp(s);
        const r = await Promise.all(Array.from({ length: 12 }, (_, i) => s.games.save(u.id, "free", megaGame(`conc${String(i).padStart(4, "0")}`))));
        expect(r.filter((x) => x.ok)).toHaveLength(5);
        expect(await s.games.count(u.id)).toBe(5);
      });

      it("cota Free 3/mês: idempotente, falha técnica não conta, concorrência respeita o limite", async () => {
        const { profile: u } = await signUp(s);
        const a = await s.quota.reserve(u.id, "free", "chave-k1");
        expect(await s.quota.reserve(u.id, "free", "chave-k1")).toMatchObject({ ok: true, replay: true, used: 1 });
        await s.quota.complete(a.ok ? a.reservation : (null as never));
        const b = await s.quota.reserve(u.id, "free", "chave-k2");
        await s.quota.cancel(b.ok ? b.reservation : (null as never));
        expect(await s.quota.used(u.id)).toBe(1);
        const r = await Promise.all(Array.from({ length: 8 }, (_, i) => s.quota.reserve(u.id, "free", `paralela-${i}`)));
        expect(r.filter((x) => x.ok)).toHaveLength(2);
        expect(await s.quota.reserve(u.id, "free", "chave-k9")).toMatchObject({ ok: false, code: "quota_exceeded", used: 3, limit: 3 });
        expect(await s.quota.completedFor(u.id)).toBe(1);
        expect(await s.quota.completedInPeriod()).toBe(1);
      });

      it("cota renova no mês civil de São Paulo", async () => {
        s = await backend.fresh(Date.parse("2026-12-31T20:00:00Z"));
        const { profile: u } = await signUp(s);
        for (const k of ["a", "b", "c"]) await s.quota.reserve(u.id, "free", `chave-${k}${k}`);
        expect((await s.quota.reserve(u.id, "free", "chave-dd")).ok).toBe(false);
        s.clock.now = Date.parse("2027-01-01T12:00:00Z");
        expect(await s.quota.reserve(u.id, "free", "chave-dd")).toMatchObject({ ok: true, used: 1, limit: 3 });
      });
    });

    /* ------------------------------------------------------- assinaturas --- */
    describe("assinatura (webhook)", () => {
      const SECRET = "segredo-de-teste";
      async function setup() {
        const { profile } = await signUp(s);
        const ck = await s.subs.startCheckout(profile.id, "monthly");
        let n = 0;
        const send = async (type: WebhookEvent["type"], over: Partial<Omit<WebhookEvent, "data">> & { data?: Partial<WebhookEvent["data"]> } = {}) => {
          const ev = { id: over.id ?? `evt_${++n}`, type, occurredAt: over.occurredAt ?? new Date(s.clock.now).toISOString(), data: { checkoutRef: ck.ref, subscriptionRef: `sub_${ck.ref}`, product: ck.product, amount: 19.9, currency: "BRL", ...(over.data ?? {}) } };
          const raw = JSON.stringify(ev);
          return { raw, r: await s.subs.process(raw, signBody(SECRET, raw), SECRET) };
        };
        return { u: profile.id, send };
      }

      it("assinatura inválida e checkout desconhecido recusados; checkout sozinho não libera", async () => {
        const { u } = await setup();
        expect(await s.subs.process("{}", "0".repeat(64), SECRET)).toMatchObject({ ok: false, code: "invalid_signature" });
        const raw = JSON.stringify({ id: "e1", type: "payment.approved", occurredAt: new Date().toISOString(), data: { checkoutRef: "ck_x", subscriptionRef: "s", product: "juntae-plus-mensal", amount: 19.9, currency: "BRL" } });
        expect(await s.subs.process(raw, signBody(SECRET, raw), SECRET)).toMatchObject({ ok: false, code: "unknown_checkout" });
        expect((await s.auth.getProfile(u))!.plan).toBe("free");
      });

      it("aprovação ativa o Plus no perfil; duplicado não duplica; id reaproveitado é recusado", async () => {
        const { u, send } = await setup();
        const first = await send("payment.approved", { id: "evt_a" });
        expect(first.r).toMatchObject({ ok: true, outcome: "applied" });
        expect((await s.auth.getProfile(u))!.plan).toBe("plus");
        const end = (await s.subs.forUser(u))!.periodEnd;
        expect(await s.subs.process(first.raw, signBody(SECRET, first.raw), SECRET)).toMatchObject({ ok: true, outcome: "duplicate" });
        expect((await s.subs.forUser(u))!.periodEnd).toBe(end);
        expect((await send("payment.approved", { id: "evt_a", data: { periodEnd: "2030-01-01T00:00:00.000Z" } })).r).toMatchObject({ ok: false, code: "event_id_conflict" });
        expect(await s.subs.repo.countEvents()).toBe(1);
      });

      it("o mesmo evento entregue em paralelo é aplicado uma única vez", async () => {
        const { u, send } = await setup();
        const ev = { id: "evt_par", type: "payment.approved", occurredAt: new Date(s.clock.now).toISOString(), data: { checkoutRef: (await s.subs.repo.latestCheckout(u, "juntae-plus-mensal"))!.ref, subscriptionRef: "sub_par", product: "juntae-plus-mensal", amount: 19.9, currency: "BRL" } };
        const raw = JSON.stringify(ev);
        const r = await Promise.all(Array.from({ length: 5 }, () => s.subs.process(raw, signBody(SECRET, raw), SECRET)));
        expect(r.filter((x) => x.ok && x.outcome === "applied")).toHaveLength(1);
        expect(r.filter((x) => x.ok && x.outcome === "duplicate")).toHaveLength(4);
        void send;
      });

      it("divergência de valor/moeda/produto não libera; cancelamento mantém até o fim; reconciliação expira", async () => {
        const { u, send } = await setup();
        expect((await send("payment.approved", { data: { amount: 1 } })).r).toMatchObject({ code: "product_mismatch" });
        expect((await send("payment.approved", { data: { currency: "USD" } })).r).toMatchObject({ ok: false });
        await send("payment.approved");
        s.clock.tick(1000);
        await send("subscription.canceled");
        expect((await s.subs.forUser(u))!.status).toBe("canceled");
        expect((await s.auth.getProfile(u))!.plan).toBe("plus");
        s.clock.tick(32 * 86_400_000);
        await s.subs.reconcile();
        expect((await s.subs.forUser(u))!.status).toBe("expired");
        expect((await s.auth.getProfile(u))!.plan).toBe("free");
      });

      it("fora de ordem não reativa; reembolso é terminal e vai para revisão; renovação estende", async () => {
        const { u, send } = await setup();
        await send("payment.approved");
        const end1 = Date.parse((await s.subs.forUser(u))!.periodEnd!);
        s.clock.tick(20 * 86_400_000);
        await send("subscription.renewed");
        expect(Date.parse((await s.subs.forUser(u))!.periodEnd!)).toBeGreaterThan(end1 + 27 * 86_400_000);
        s.clock.tick(5000);
        await send("subscription.canceled");
        expect((await send("subscription.renewed", { occurredAt: new Date(s.clock.now - 60_000).toISOString() })).r).toMatchObject({ outcome: "stale_ignored" });
        await send("payment.refunded");
        expect(await s.subs.forUser(u)).toMatchObject({ status: "refunded", needsReview: true });
        expect((await s.auth.getProfile(u))!.plan).toBe("free");
        expect((await s.subs.repo.listEvents(10)).length).toBeGreaterThan(3);
      });
    });

    /* ------------------------------------------------------- atendimento --- */
    describe("atendimento", () => {
      async function people() {
        const client = (await signUp(s, "Cliente Um")).profile;
        const ag1 = (await signUp(s, "Atendente Um")).profile;
        const ag2 = (await signUp(s, "Atendente Dois")).profile;
        const su = (await signUp(s, "Supervisora")).profile;
        const actor = (id: string, agent = false, supervisor = false): Actor => ({ userId: id, agent, supervisor });
        return { client, user: actor(client.id), a1: actor(ag1.id, true), a2: actor(ag2.id, true), sup: actor(su.id, true, true), stranger: actor(ag2.id) };
      }
      const open = (id: string, name = "Cliente Um") => s.chat.open({ id, name }, "demo-ms-1", "Olá", null);

      it("retoma conversa aberta (inclusive em paralelo) em vez de duplicar", async () => {
        const p = await people();
        const [c1, c2, c3] = await Promise.all([open(p.client.id), open(p.client.id), open(p.client.id)]);
        expect(new Set([c1.id, c2.id, c3.id]).size).toBe(1);
        expect(await s.chat.listForUser(p.client.id)).toHaveLength(1);
      });

      it("fila dupla: um único vencedor com tentativas concorrentes", async () => {
        const p = await people();
        const c = await open(p.client.id);
        const r = await Promise.all([p.a1, p.a2, p.sup].map((a) => s.chat.claim(c.id, a)));
        expect(r.filter((x) => x.ok)).toHaveLength(1);
        expect(r.filter((x) => !x.ok).every((x) => !x.ok && x.code === "already_claimed")).toBe(true);
        expect(await s.chat.claim(c.id, p.user)).toMatchObject({ ok: false });
      });

      it("acesso, texto, anexos privados, não lidas", async () => {
        const p = await people();
        const c = await open(p.client.id);
        await s.chat.claim(c.id, p.a1);
        const fresh = (await s.chat.get(c.id))!;
        expect(s.chat.canView(fresh, p.stranger)).toBe(false);
        expect(s.chat.canView(fresh, p.sup)).toBe(true);
        expect(await s.chat.post(c.id, p.a2, "oi")).toMatchObject({ ok: false });
        expect(await s.chat.post(c.id, p.sup, "oi")).toMatchObject({ ok: false, code: "forbidden" });
        expect(await s.chat.post(c.id, p.a1, "Olá!")).toMatchObject({ ok: true });
        expect(await s.chat.post(c.id, p.user, "x".repeat(2001))).toMatchObject({ ok: false, code: "too_long" });
        expect((await s.chat.get(c.id))!.unreadForUser).toBe(1);
        const msgs = await s.chat.messagesOf((await s.chat.get(c.id))!, p.user);
        expect(msgs.map((m) => m.author)).toEqual(["system", "system", "agent"]);
        expect((await s.chat.get(c.id))!.unreadForUser).toBe(0);
        expect(await s.chat.attach(c.id, p.user, new TextEncoder().encode("<svg onload=1>"))).toMatchObject({ code: "unsupported_type" });
        const at = await s.chat.attach(c.id, p.user, PNG);
        const attId = at.ok ? at.message.attachmentId! : "";
        const got = await s.chat.attachment(c.id, attId, p.user);
        expect(got?.mime).toBe("image/png");
        expect([...got!.bytes]).toEqual([...PNG]);
        expect(await s.chat.attachment(c.id, attId, p.stranger)).toBeNull();
      });

      it("transferência registrada; encerramento bloqueia mensagens; métricas", async () => {
        const p = await people();
        const c = await open(p.client.id);
        await s.chat.claim(c.id, p.a1);
        expect(await s.chat.transfer(c.id, p.a2, p.a2.userId, true)).toMatchObject({ ok: false, code: "forbidden" });
        expect(await s.chat.transfer(c.id, p.a1, "nao-atendente", false)).toMatchObject({ ok: false });
        expect(await s.chat.transfer(c.id, p.a1, p.a2.userId, true)).toMatchObject({ ok: true });
        expect((await s.chat.get(c.id))!.agentId).toBe(p.a2.userId);
        await s.chat.post(c.id, p.a2, "Assumi daqui");
        await s.chat.close(c.id, p.user);
        expect(await s.chat.post(c.id, p.user, "oi")).toMatchObject({ ok: false, code: "closed" });
        expect((await s.chat.events()).map((e) => e.kind).sort()).toEqual(["aberta", "assumida", "encerrada", "transferida"]);
        expect(await s.chat.stats()).toMatchObject({ closed: 1, transfers: 1, waiting: 0 });
        expect((await s.chat.queue(p.sup)).length).toBe(1);
        expect(await s.chat.queue(p.a1)).toHaveLength(0);
      });
    });

    /* --------------------------------------- equipe, auditoria, bolões etc. --- */
    describe("operação", () => {
      it("equipe: conceder, consultar, revogar", async () => {
        const { profile: u } = await signUp(s);
        await s.staff.grant(u.id, "attendant", "seed");
        expect(await s.staff.roleOf(u.id)).toBe("attendant");
        expect((await s.staff.withPermission("support.queue")).map((m) => m.userId)).toEqual([u.id]);
        await s.staff.grant(u.id, "admin", "seed");
        expect(await s.staff.roleOf(u.id)).toBe("admin");
        expect(await s.staff.revoke(u.id)).toBe(true);
        expect(await s.staff.roleOf(u.id)).toBeNull();
        expect(await s.staff.revoke(u.id)).toBe(false);
      });

      it("auditoria: grava e filtra, mais recente primeiro", async () => {
        await s.audit.record({ actor: "user:x", action: "a.um", entity: "settings", entityId: "geral" });
        await s.audit.record({ actor: "user:x", action: "a.dois", entity: "pool", entityId: "p1", details: { k: 1 } });
        const all = await s.audit.list();
        expect(all.map((e) => e.action)).toEqual(["a.dois", "a.um"]);
        expect(all[0]!.details).toEqual({ k: 1 });
        expect((await s.audit.list({ entity: "settings" })).map((e) => e.action)).toEqual(["a.um"]);
      });

      it("configurações: validação e persistência", async () => {
        expect(await s.settings.update({ operatingHours: [{ weekday: 1, open: "19:00", close: "09:00" }] })).toMatchObject({ ok: false });
        expect(await s.settings.update({ adjustable: { supportChat: false, resultNotifications: true }, texts: { outOfHours: "Fora", supportGreeting: "Oi" } })).toEqual({ ok: true });
        const cur = await s.settings.get();
        expect(cur.adjustable.supportChat).toBe(false);
        expect(cur.texts.outOfHours).toBe("Fora");
        expect(cur.operatingHours.length).toBeGreaterThan(0);
      });

      it("bolões: vitrine inicial, rascunho invisível, publicar e editar", async () => {
        expect((await s.pools.list()).map((p) => p.id).sort()).toEqual(["demo-lf-1", "demo-ms-1", "demo-qn-1"]);
        const r = await s.pools.create({ modality: "quina", title: "Bolão Quina teste", contestNumber: 5, drawDate: "2026-12-10", availability: "ultimas", description: "Exemplo" });
        if (!r.ok) throw new Error(r.errors.join());
        expect(await s.pools.get(r.pool.id)).toBeUndefined();
        expect((await s.pools.get(r.pool.id, true))?.drawDate).toBe("2026-12-10");
        expect(await s.pools.setPublished(r.pool.id, true)).toBe(true);
        expect((await s.pools.update(r.pool.id, { title: "Novo título" })).ok).toBe(true);
        expect((await s.pools.get(r.pool.id))?.title).toBe("Novo título");
        expect(await s.pools.update(r.pool.id, { description: "Ganhe R$ 100" })).toMatchObject({ ok: false });
      });

      it("notificações: só para quem optou, sem duplicar", async () => {
        const u1 = (await signUp(s)).profile.id, u2 = (await signUp(s)).profile.id, u3 = (await signUp(s)).profile.id;
        await s.push.setPrefs(u1, { enabled: true, modalities: ["mega-sena"] });
        await s.push.setPrefs(u2, { enabled: false, modalities: ["mega-sena"] });
        await s.push.setPrefs(u3, { enabled: true, modalities: ["quina"] });
        expect(await s.push.notifyPublished("mega-sena", "Mega-Sena", 10)).toBe(1);
        expect(await s.push.notifyPublished("mega-sena", "Mega-Sena", 10)).toBe(0);
        expect(await s.push.notifyPublished("mega-sena", "Mega-Sena", 11)).toBe(1);
        expect(await s.push.outbox(u1)).toHaveLength(2);
        expect((await s.push.outbox(u1))[0]!.title).toBe("Resultado da Mega-Sena");
        expect(await s.push.outbox(u2)).toHaveLength(0);
        expect(await s.push.subscribers()).toBe(2);
        expect((await s.push.getPrefs(u3)).modalities).toEqual(["quina"]);
      });

      it("avisos no aparelho: inscrição por dono, entrega só das novas e limpeza das expiradas", async () => {
        const u1 = (await signUp(s, "Ana Souza")).profile.id;
        const u2 = (await signUp(s, "Bruno Lima")).profile.id;
        const sub = (n: string) => ({ endpoint: `https://fcm.googleapis.com/fcm/send/${n}`, keys: { p256dh: "B".repeat(87), auth: "a".repeat(22) } });
        await s.push.saveSubscription(u1, sub("um"));
        await s.push.saveSubscription(u1, sub("dois"));
        await s.push.saveSubscription(u2, sub("tres"));
        expect(await s.push.removeSubscription(u2, sub("um").endpoint)).toBe(false); // só o dono remove
        expect(await s.push.subscriptionsOf(u1)).toHaveLength(2);
        await s.push.saveSubscription(u2, sub("dois")); // mesmo aparelho, outra conta: a inscrição muda de dono
        expect((await s.push.subscriptionsOf(u1)).map((x) => x.endpoint)).toEqual([sub("um").endpoint]);
        expect(await s.push.countSubscriptions()).toBe(3);

        await s.push.setPrefs(u1, { enabled: true, modalities: ["mega-sena"] });
        await s.push.setPrefs(u2, { enabled: true, modalities: ["mega-sena"] });
        const first = await s.push.notifyPublishedList("mega-sena", "Mega-Sena", 2900);
        expect(first.map((o) => o.userId).sort()).toEqual([u1, u2].sort());
        expect(await s.push.notifyPublishedList("mega-sena", "Mega-Sena", 2900)).toEqual([]); // sem duplicar

        const sender = new MockPushSender();
        sender.expired.add(sub("tres").endpoint);
        const report = await deliver(s.push, sender, first);
        expect(report).toEqual({ sent: 2, expired: 1, failed: 0 });
        expect(JSON.parse(sender.sent[0]!.payload)).toMatchObject({ title: "Resultado da Mega-Sena", url: "/loterias/mega-sena" });
        expect((await s.push.subscriptionsOf(u2)).map((x) => x.endpoint)).toEqual([sub("dois").endpoint]); // expirada saiu
        expect(await deliver(s.push, null, first)).toEqual({ sent: 0, expired: 0, failed: 0 }); // sem chaves: simulado

        await s.push.forgetUser(u1);
        expect(await s.push.subscriptionsOf(u1)).toEqual([]);
      });

      it("métricas: funil com denominador, eventos únicos, ativos", async () => {
        const a = s.analytics;
        for (const x of ["a:1", "a:2", "u:1", "u:2"]) await a.track("visita", x);
        await a.track("cadastro_verificado", "u:1"); await a.track("cadastro_verificado", "u:2");
        await a.track("plus_visualizado", "u:1"); await a.track("plus_visualizado", "u:1", { phone: "119" });
        expect(await a.track("primeiro_ocr_valido", "u:1", undefined, { once: true })).toBe(true);
        expect(await a.track("primeiro_ocr_valido", "u:1", undefined, { once: true })).toBe(false);
        const from = s.clock.now - 1000, to = s.clock.now + 1000;
        const f = await a.funnel(from, to);
        expect(f.slice(0, 3).map((x) => [x.count, x.denominator])).toEqual([[4, null], [2, 4], [1, 2]]);
        expect(f[1]!.rate).toBe(0.5);
        expect(await a.activeUsers(from, to)).toBe(2);
        expect((await a.counts(from, to)).plus_visualizado).toBe(2);
      });
    });
  });
}

/* ------------------------------------------------ resultados reais (Caixa) --- */
import CAIXA from "@/server/results/amostra-caixa-2026-12-05.json";
import { syncResults } from "@/server/results/sync";
import { CAIXA_SLUG, type CaixaJson } from "@/server/results/caixa";
import { MODALITY_IDS, type ModalityId } from "@/domain/modalities";

/** Fonte simulada a partir de respostas reais capturadas em 05/12/2026 (e variações por concurso). */
function fakeCaixa(overrides: Partial<Record<string, CaixaJson>> = {}) {
  const calls: string[] = [];
  const fetcher = async (m: ModalityId, n?: number): Promise<CaixaJson> => {
    calls.push(`${m}${n ? `#${n}` : ""}`);
    const base = (overrides[CAIXA_SLUG[m]] ?? (CAIXA as Record<string, CaixaJson>)[CAIXA_SLUG[m]]);
    if (!base) throw new Error("HTTP 500");
    if (!n || n === base.numero) return base;
    if (m !== "mega-sena") throw new Error("HTTP 404");
    // Mega-Sena: concursos anteriores com dezenas diferentes e válidas.
    const d = [1, 2, 3, 4, 5, 6].map((x) => String(((n * 7 + x * 9) % 60) + 1).padStart(2, "0"));
    return { ...base, numero: n, dataApuracao: "01/12/2026", listaDezenas: [...new Set(d)].length === 6 ? d : ["10", "20", "30", "40", "50", "60"] };
  };
  return { fetcher, calls };
}

for (const backend of allBackends()) {
  describe(`resultados reais — ${backend.name}`, () => {
    let s: Services;
    beforeAll(() => backend.setup(), 60_000);
    afterAll(() => backend.teardown());
    beforeEach(async () => { s = await backend.fresh(); });

    it("guarda os 10 resultados públicos válidos; Super Sete fora do ar não impede os outros", async () => {
      const { fetcher } = fakeCaixa();
      const r = await syncResults(s.results, fetcher, { backfillPerRun: 0, now: () => new Date("2026-12-05T20:00:00-03:00") });
      expect(r.counts).toMatchObject({ inserted: 10, rejected: 0, failed: 1 });
      expect(r.errors[0]).toMatchObject({ modality: "super-sete" });
      const ds = (await s.results.history("dupla-sena"))[0]!;
      expect(ds).toMatchObject({ number: 3040, date: "2026-12-04", status: "published", source: "caixa", demo: false });
      expect(ds.segments.map((x) => x.key)).toEqual(["sorteio1", "sorteio2"]);
      expect(ds.prizes!.map((p) => p.tierId)).toEqual(["sorteio1:6", "sorteio1:5", "sorteio1:4", "sorteio1:3", "sorteio2:6", "sorteio2:5", "sorteio2:4", "sorteio2:3"]);
      expect((await s.results.get("federal", 6122))!.segments[0]).toMatchObject({ values: ["59034", "13010", "09991", "59398", "78711"] });
      expect((await s.results.get("dia-de-sorte", 1364))!.segments[1]).toMatchObject({ kind: "month", value: 12 });
      expect((await s.results.get("timemania", 2476))!.segments[1]).toMatchObject({ kind: "team", value: 0, name: "AMERICA /MG" });
      expect((await s.results.get("mais-milionaria", 413))!.segments[1]).toMatchObject({ values: [1, 5] });
      const loteca = (await s.results.get("loteca", 1286))!;
      expect((loteca.segments[0] as { values: { outcome: string }[] }).values.map((m) => m.outcome).join("")).toBe("12X1111X111211"); // calculado dos gols
      expect((await s.results.get("mega-sena", 3094))!).toMatchObject({ accumulated: true, nextDraw: { number: 3095, date: "2026-12-06", estimatedPrize: 130000000 } });
      // Concurso recente publicado gera aviso; nada duplicado numa segunda execução.
      // Federal (02/12) já é antiga para aviso; Super Sete não veio.
      expect(r.published.map((c) => c.modality).sort()).toEqual(MODALITY_IDS.filter((m) => m !== "super-sete" && m !== "federal").sort());
      const again = await syncResults(s.results, fetcher, { backfillPerRun: 0 });
      expect(again.counts).toMatchObject({ inserted: 0, unchanged: 10 });
      expect(again.published).toEqual([]);
      expect((await s.results.lastRuns(2)).length).toBe(2);
    });

    it("completa o histórico aos poucos e nunca sobrescreve números já guardados", async () => {
      const { fetcher, calls } = fakeCaixa();
      await syncResults(s.results, fetcher, { modalities: ["mega-sena"], backfillPerRun: 3 });
      expect(await s.results.numbers("mega-sena")).toEqual([3094, 3093, 3092, 3091]);
      expect(calls).toEqual(["mega-sena", "mega-sena#3093", "mega-sena#3092", "mega-sena#3091"]);
      const changed = { ...(CAIXA as Record<string, CaixaJson>).megasena!, listaDezenas: ["02", "09", "17", "22", "28", "53"] };
      const r = await syncResults(s.results, fakeCaixa({ megasena: changed }).fetcher, { modalities: ["mega-sena"], backfillPerRun: 0 });
      expect(r.counts.conflict).toBe(1);
      expect((await s.results.get("mega-sena", 3094))!.segments[0]).toMatchObject({ values: [1, 9, 17, 22, 28, 53] });
    });

    it("rateio que chega depois completa o concurso; leitura incompleta não apaga rateio", async () => {
      const base = (CAIXA as Record<string, CaixaJson>).quina!;
      const semRateio = { ...base, listaRateioPremio: base.listaRateioPremio!.map((t) => ({ ...t, numeroDeGanhadores: 0, valorPremio: 0 })) };
      await syncResults(s.results, fakeCaixa({ quina: semRateio }).fetcher, { modalities: ["quina"], backfillPerRun: 0 });
      expect((await s.results.get("quina", 7178))!).toMatchObject({ status: "awaiting-prizes", prizes: null });
      const r = await syncResults(s.results, fakeCaixa().fetcher, { modalities: ["quina"], backfillPerRun: 0, now: () => new Date("2026-12-05T10:00:00-03:00") });
      expect(r.counts.updated).toBe(1);
      expect(r.published.map((c) => c.number)).toEqual([7178]);
      expect((await s.results.get("quina", 7178))!.prizes![1]).toMatchObject({ winners: 31, amountEach: 10808.91 });
      await syncResults(s.results, fakeCaixa({ quina: semRateio }).fetcher, { modalities: ["quina"], backfillPerRun: 0 });
      expect((await s.results.get("quina", 7178))!.status).toBe("published");
    });

    it("rejeita resposta fora das regras sem inventar nada", async () => {
      const bad = { ...(CAIXA as Record<string, CaixaJson>).lotofacil!, listaDezenas: ["01", "02", "03"] };
      const r = await syncResults(s.results, fakeCaixa({ lotofacil: bad }).fetcher, { modalities: ["lotofacil"], backfillPerRun: 0 });
      expect(r.counts.rejected).toBe(1);
      expect(await s.results.history("lotofacil")).toEqual([]);
    });
  });
}
