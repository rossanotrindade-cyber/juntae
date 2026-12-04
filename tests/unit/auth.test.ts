import { beforeEach, describe, expect, it } from "vitest";
import { normalizeBrazilianWhatsApp, maskPhone } from "@/server/auth/phone";
import { AuthService, validateName } from "@/server/auth/service";
import { MockOtpDelivery } from "@/server/auth/otp-adapter";
import { AUTH_POLICY, LEGAL_VERSIONS } from "@/server/auth/policy";

describe("WhatsApp brasileiro", () => {
  it.each([
    ["(11) 98765-4321", "+5511987654321"],
    ["+55 21 99999 0000", "+5521999990000"],
    ["011987654321", "+5511987654321"],
    ["5585988887777", "+5585988887777"],
  ])("%s → %s", (input, e164) => {
    const r = normalizeBrazilianWhatsApp(input);
    expect(r.ok && r.e164).toBe(e164);
  });
  it.each(["1198765432", "(20) 98765-4321", "(11) 3876-5432", "abc", "", "+1 415 555 0100"])("rejeita %s", (input) => {
    expect(normalizeBrazilianWhatsApp(input).ok).toBe(false);
  });
  it("mascara para exibição", () => expect(maskPhone("+5511987654321")).toBe("(11) 9••••-4321"));
});

describe("nome", () => {
  it("valida", () => {
    expect(validateName("Maria da Silva")).toBeNull();
    expect(validateName("M")).not.toBeNull();
    expect(validateName("<script>")).not.toBeNull();
    expect(validateName("João 123")).not.toBeNull();
  });
});

describe("ciclo de autenticação (mock)", () => {
  let now: number;
  let delivery: MockOtpDelivery;
  let auth: AuthService;
  const PHONE = "(11) 98765-4321";
  const E164 = "+5511987654321";
  const signupInput = (ticket: string) => ({ ticket, name: "Ana Souza", adult: true, termsVersion: LEGAL_VERSIONS.terms, privacyVersion: LEGAL_VERSIONS.privacy });

  beforeEach(() => {
    now = Date.UTC(2026, 11, 4, 12);
    delivery = new MockOtpDelivery();
    auth = new AuthService(delivery, () => now);
  });

  async function register() {
    await auth.start(PHONE, "1.1.1.1");
    const v = auth.verify(PHONE, delivery.outbox.get(E164)!);
    if (!v.ok || v.kind !== "signup") throw new Error("esperava cadastro");
    const s = auth.completeSignup(signupInput(v.ticket));
    if (!s.ok) throw new Error(s.message);
    return s;
  }

  it("primeiro cadastro: código → ticket → dados → sessão; código guardado só como hash", async () => {
    const r = await auth.start(PHONE, "1.1.1.1");
    expect(r.ok && r.masked).toBe("(11) 9••••-4321");
    const code = delivery.outbox.get(E164)!;
    expect(code).toMatch(/^\d{6}$/);
    expect(JSON.stringify([...(auth as unknown as { otps: Map<string, unknown> }).otps.values()])).not.toContain(code);
    const v = auth.verify(PHONE, code);
    expect(v.ok && v.kind).toBe("signup");
    const s = auth.completeSignup(signupInput((v as { ticket: string }).ticket));
    expect(s.ok).toBe(true);
    if (s.ok) {
      expect(s.profile).toMatchObject({ name: "Ana Souza", phoneE164: E164, termsVersion: LEGAL_VERSIONS.terms, marketingConsent: { granted: false } });
      expect(auth.authenticate(s.token).ok).toBe(true);
    }
  });

  it("cadastro exige 18+, termos vigentes e nome válido; ticket é de uso único", async () => {
    await auth.start(PHONE, "1.1.1.1");
    const v = auth.verify(PHONE, delivery.outbox.get(E164)!) as { ticket: string };
    expect(auth.completeSignup({ ...signupInput(v.ticket), adult: false })).toMatchObject({ ok: false, code: "not_adult" });
    expect(auth.completeSignup({ ...signupInput(v.ticket), termsVersion: "antiga" })).toMatchObject({ ok: false, code: "terms_required" });
    expect(auth.completeSignup({ ...signupInput(v.ticket), name: "1" })).toMatchObject({ ok: false, code: "invalid_name" });
    expect(auth.completeSignup(signupInput(v.ticket)).ok).toBe(true);
    expect(auth.completeSignup(signupInput(v.ticket))).toMatchObject({ ok: false, code: "invalid_ticket" });
  });

  it("consentimento de marketing é separado e opcional", async () => {
    await auth.start(PHONE, "1.1.1.1");
    const v = auth.verify(PHONE, delivery.outbox.get(E164)!) as { ticket: string };
    const s = auth.completeSignup({ ...signupInput(v.ticket), marketingOptIn: true });
    expect(s.ok && s.profile.marketingConsent.granted).toBe(true);
  });

  it("código: expira, uso único, tentativas limitadas", async () => {
    await auth.start(PHONE, "1.1.1.1");
    const code = delivery.outbox.get(E164)!;
    const wrong = code === "000000" ? "111111" : "000000";
    for (let i = 0; i < AUTH_POLICY.otp.maxAttempts; i++) expect(auth.verify(PHONE, wrong)).toMatchObject({ code: "wrong_code" });
    expect(auth.verify(PHONE, code)).toMatchObject({ code: "too_many_attempts" });

    now += AUTH_POLICY.otp.resendCooldownMs;
    await auth.start(PHONE, "1.1.1.1");
    now += AUTH_POLICY.otp.ttlMs + 1;
    expect(auth.verify(PHONE, delivery.outbox.get(E164)!)).toMatchObject({ code: "expired" });

    await auth.start(PHONE, "1.1.1.1");
    const fresh = delivery.outbox.get(E164)!;
    expect(auth.verify(PHONE, fresh).ok).toBe(true);
    expect(auth.verify(PHONE, fresh)).toMatchObject({ code: "no_code" });
  });

  it("rate limit: cooldown de reenvio, limite por telefone e por IP", async () => {
    await auth.start(PHONE, "1.1.1.1");
    expect(await auth.start(PHONE, "1.1.1.1")).toMatchObject({ code: "cooldown" });
    for (let i = 1; i < AUTH_POLICY.otp.maxSendsPerPhonePerHour; i++) {
      now += AUTH_POLICY.otp.resendCooldownMs;
      expect((await auth.start(PHONE, `9.9.9.${i}`)).ok).toBe(true);
    }
    now += AUTH_POLICY.otp.resendCooldownMs;
    expect(await auth.start(PHONE, "8.8.8.8")).toMatchObject({ code: "rate_limited" });
    // por IP
    const ipAuth = new AuthService(new MockOtpDelivery(), () => now);
    for (let i = 0; i < AUTH_POLICY.otp.maxSendsPerIpPerHour; i++) await ipAuth.start(`(11) 9${String(10000000 + i)}`, "6.6.6.6");
    expect(await ipAuth.start("(21) 99999-0000", "6.6.6.6")).toMatchObject({ code: "rate_limited" });
  });

  it("uso cotidiano não pede código; login em outro aparelho exige código de novo", async () => {
    const s = await register();
    now += 3600_000;
    expect(auth.authenticate(s.token).ok).toBe(true);
    // novo aparelho: só com código
    now += AUTH_POLICY.otp.resendCooldownMs;
    await auth.start(PHONE, "2.2.2.2");
    const v = auth.verify(PHONE, delivery.outbox.get(E164)!);
    expect(v.ok && v.kind).toBe("session");
    expect(auth.activeSessions(s.profile.id)).toBe(2);
  });

  it("rotação de token e detecção de reuso revoga a família", async () => {
    const s = await register();
    now += AUTH_POLICY.session.rotateAfterMs + 1;
    const a = auth.authenticate(s.token);
    expect(a.ok && a.rotatedToken).toBeTruthy();
    const newToken = (a as { rotatedToken: string }).rotatedToken;
    expect(auth.authenticate(newToken).ok).toBe(true);
    // reapresentar o token antigo (ex.: roubado) encerra tudo
    expect(auth.authenticate(s.token)).toMatchObject({ code: "session_reuse" });
    expect(auth.authenticate(newToken)).toMatchObject({ code: "invalid_session" });
  });

  it("expiração por inatividade e absoluta", async () => {
    const s = await register();
    now += AUTH_POLICY.session.idleTtlMs + 1;
    expect(auth.authenticate(s.token)).toMatchObject({ code: "session_expired" });

    const auth2 = new AuthService(delivery, () => now);
    await auth2.start("(21) 99999-0000", "3.3.3.3");
    const v = auth2.verify("(21) 99999-0000", delivery.outbox.get("+5521999990000")!) as { ticket: string };
    const s2 = auth2.completeSignup(signupInput(v.ticket)) as { token: string };
    let token = s2.token;
    const start = now;
    while (now - start <= AUTH_POLICY.session.absoluteTtlMs) {
      now += 30 * 24 * 3600_000;
      const r = auth2.authenticate(token);
      if (!r.ok) { expect(r.code).toBe("session_expired"); return; }
      token = r.rotatedToken ?? token;
    }
    throw new Error("sessão não expirou no limite absoluto");
  });

  it("logout revoga a sessão; logoutAll revoga todos os aparelhos", async () => {
    const s = await register();
    auth.logout(s.token);
    expect(auth.authenticate(s.token).ok).toBe(false);
    now += AUTH_POLICY.otp.resendCooldownMs;
    await auth.start(PHONE, "1.1.1.1");
    const v = auth.verify(PHONE, delivery.outbox.get(E164)!) as { token: string };
    auth.logoutAll(s.profile.id);
    expect(auth.authenticate(v.token).ok).toBe(false);
  });

  it("informar só o telefone nunca autentica", () => {
    expect(auth.authenticate(undefined)).toMatchObject({ code: "no_session" });
    expect(auth.authenticate(E164)).toMatchObject({ code: "invalid_session" });
  });
});
