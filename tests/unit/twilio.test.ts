import { afterEach, describe, expect, it, vi } from "vitest";
import { AuthService } from "@/server/auth/service";
import { createOtpDelivery, otpProviderKind, TwilioVerifyDelivery, type TwilioConfig } from "@/server/auth/otp-adapter";

const CFG: TwilioConfig = { accountSid: "AC" + "1".repeat(32), authToken: "t".repeat(32), serviceSid: "VA" + "2".repeat(32), channel: "whatsapp" };
const ENV = { OTP_PROVIDER: "twilio-verify", TWILIO_ACCOUNT_SID: CFG.accountSid, TWILIO_AUTH_TOKEN: CFG.authToken, TWILIO_VERIFY_SERVICE_SID: CFG.serviceSid };

/** Twilio de mentira: guarda as chamadas e aprova só o código "424242". */
function fakeTwilio(opts: { failSend?: boolean } = {}) {
  const calls: { url: string; body: URLSearchParams; auth: string }[] = [];
  const http = (async (url: string, init: RequestInit) => {
    const body = new URLSearchParams(String(init.body));
    calls.push({ url, body, auth: String((init.headers as Record<string, string>).authorization) });
    if (url.endsWith("/Verifications")) return opts.failSend ? new Response("{}", { status: 503 }) : Response.json({ status: "pending" }, { status: 201 });
    return Response.json({ status: body.get("Code") === "424242" ? "approved" : "pending", valid: body.get("Code") === "424242" });
  }) as unknown as typeof fetch;
  return { calls, http };
}

describe("Twilio Verify (desligado por padrão)", () => {
  afterEach(() => { vi.unstubAllEnvs(); });
  it("só liga com OTP_PROVIDER e as três chaves em formato válido", () => {
    expect(otpProviderKind({})).toBe("mock");
    expect(otpProviderKind({ ...ENV, OTP_PROVIDER: undefined })).toBe("mock");
    expect(otpProviderKind({ ...ENV, TWILIO_AUTH_TOKEN: "curto" })).toBe("mock");
    expect(otpProviderKind(ENV)).toBe("twilio-verify");
    expect(createOtpDelivery({}).kind).toBe("mock");
    expect(createOtpDelivery(ENV).kind).toBe("twilio-verify");
  });

  it("envia por WhatsApp em português e confere pela Twilio; o app não conhece o código", async () => {
    const t = fakeTwilio();
    const auth = new AuthService(new TwilioVerifyDelivery(CFG, t.http));
    const started = await auth.start("(11) 98765-4321", "1.1.1.1");
    expect(started).toMatchObject({ ok: true });
    expect(started.ok && "devCode" in started).toBe(false);
    expect(t.calls[0]!.url).toBe(`https://verify.twilio.com/v2/Services/${CFG.serviceSid}/Verifications`);
    expect(Object.fromEntries(t.calls[0]!.body)).toEqual({ To: "+5511987654321", Channel: "whatsapp", Locale: "pt-BR" });
    expect(t.calls[0]!.auth).toBe(`Basic ${Buffer.from(`${CFG.accountSid}:${CFG.authToken}`).toString("base64")}`);

    expect(await auth.verify("(11) 98765-4321", "111111")).toMatchObject({ ok: false, code: "wrong_code" });
    expect(await auth.verify("(11) 98765-4321", "424242")).toMatchObject({ ok: true, kind: "signup" });
    // uso único: o mesmo código não serve de novo
    expect(await auth.verify("(11) 98765-4321", "424242")).toMatchObject({ ok: false, code: "no_code" });
  });

  it("limite de tentativas continua valendo antes de perguntar à Twilio", async () => {
    const t = fakeTwilio();
    const auth = new AuthService(new TwilioVerifyDelivery(CFG, t.http));
    await auth.start("(11) 98765-4321", "1.1.1.1");
    for (let i = 0; i < 5; i++) await auth.verify("(11) 98765-4321", "111111");
    expect(await auth.verify("(11) 98765-4321", "424242")).toMatchObject({ ok: false, code: "too_many_attempts" });
    expect(t.calls.filter((c) => c.url.endsWith("VerificationCheck")).length).toBeLessThanOrEqual(5);
  });

  it("em produção, o mock fecha novos logins e a Twilio reabre", async () => {
    vi.stubEnv("VERCEL_ENV", "production");
    expect(await new AuthService().start("(11) 98765-4321", "1.1.1.1")).toMatchObject({ ok: false, code: "otp_unavailable" });
    const auth = new AuthService(new TwilioVerifyDelivery(CFG, fakeTwilio().http));
    const started = await auth.start("(11) 98765-4321", "1.1.1.1");
    expect(started).toMatchObject({ ok: true });
    expect(started.ok && "devCode" in started).toBe(false);
  });

  it("falha da Twilio no envio vira mensagem amigável e não bloqueia novo pedido", async () => {
    const auth = new AuthService(new TwilioVerifyDelivery(CFG, fakeTwilio({ failSend: true }).http));
    expect(await auth.start("(11) 98765-4321", "1.1.1.1")).toMatchObject({ ok: false, code: "send_failed", status: 502 });
    expect(await auth.verify("(11) 98765-4321", "424242")).toMatchObject({ ok: false, code: "no_code" });
  });
});
