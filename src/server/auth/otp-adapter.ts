/**
 * Adaptadores de entrega de código.
 *  - mock: o código aparece na tela só fora de produção (desenvolvimento e testes).
 *  - twilio-verify: a Twilio gera, envia por WhatsApp e confere o código. Liga só quando
 *    OTP_PROVIDER=twilio-verify E as três chaves da Twilio estão configuradas (ver docs/auth.md).
 * O código nunca é registrado em log.
 */
export interface OtpDelivery {
  readonly kind: "mock" | "twilio-verify";
  /** true quando o provedor gera e confere o código (o app não conhece o código). */
  readonly managesCode: boolean;
  /** Envia o código. Com managesCode, `code` é ignorado. */
  send(phoneE164: string, code: string): Promise<void>;
  /** Só com managesCode: pergunta ao provedor se o código está certo. */
  check?(phoneE164: string, code: string): Promise<boolean>;
}

type Env = Record<string, string | undefined>;

/**
 * Ambiente lógico. FONTE ÚNICA para decisões de segurança (código na tela, ferramentas de dev,
 * checkout simulado, segredos obrigatórios).
 *
 * Segurança (auditoria 06/12/2026, VULN-01): antes dependia só de NEXT_PUBLIC_APP_ENV, que não estava
 * definido no site publicado — o site principal rodava como "desenvolvimento". Agora a própria Vercel
 * decide: VERCEL_ENV=production é sempre produção, mesmo sem a variável manual (fail-closed).
 */
export function appEnv(env: Record<string, string | undefined> = process.env): "development" | "staging" | "production" {
  const v = env.NEXT_PUBLIC_APP_ENV;
  if (v === "production" || env.VERCEL_ENV === "production") return "production";
  if (v === "staging" || env.VERCEL_ENV === "preview") return "staging";
  return "development";
}

export interface TwilioConfig { accountSid: string; authToken: string; serviceSid: string; channel: "whatsapp" | "sms" }

/** Configuração da Twilio, ou null se faltar algo ou o formato não bater (falha fechada: segue no mock). */
export function twilioConfig(env: Env = process.env): TwilioConfig | null {
  const accountSid = env.TWILIO_ACCOUNT_SID?.trim() ?? "";
  const authToken = env.TWILIO_AUTH_TOKEN?.trim() ?? "";
  const serviceSid = env.TWILIO_VERIFY_SERVICE_SID?.trim() ?? "";
  if (!/^AC[0-9a-f]{32}$/i.test(accountSid) || authToken.length < 32 || !/^VA[0-9a-f]{32}$/i.test(serviceSid)) return null;
  return { accountSid, authToken, serviceSid, channel: env.TWILIO_VERIFY_CHANNEL?.trim() === "sms" ? "sms" : "whatsapp" };
}

export function otpProviderKind(env: Env = process.env): "mock" | "twilio-verify" {
  return env.OTP_PROVIDER?.trim() === "twilio-verify" && twilioConfig(env) ? "twilio-verify" : "mock";
}

/** O código só pode aparecer na tela quando o provedor é o mock E o ambiente não é produção. */
export function exposeDevCode(): boolean {
  return otpProviderKind() === "mock" && appEnv() !== "production";
}

export class MockOtpDelivery implements OtpDelivery {
  readonly kind = "mock" as const;
  readonly managesCode = false;
  readonly outbox = new Map<string, string>();
  async send(phoneE164: string, code: string) {
    if (appEnv() === "production") throw new Error("OTP mock não pode ser usado em produção");
    this.outbox.set(phoneE164, code);
  }
}

type Fetch = typeof fetch;

/** Twilio Verify pela API REST (sem SDK). Docs: https://www.twilio.com/docs/verify/api */
export class TwilioVerifyDelivery implements OtpDelivery {
  readonly kind = "twilio-verify" as const;
  readonly managesCode = true;
  constructor(private cfg: TwilioConfig, private http: Fetch = fetch) {}

  private async post(path: string, form: Record<string, string>): Promise<{ status?: string; valid?: boolean }> {
    const res = await this.http(`https://verify.twilio.com/v2/Services/${this.cfg.serviceSid}/${path}`, {
      method: "POST",
      headers: {
        authorization: `Basic ${Buffer.from(`${this.cfg.accountSid}:${this.cfg.authToken}`).toString("base64")}`,
        "content-type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams(form).toString(),
      signal: AbortSignal.timeout(10_000),
      cache: "no-store",
    });
    // 404 na conferência = verificação expirada, já aprovada ou inexistente: trata como código inválido.
    if (path === "VerificationCheck" && res.status === 404) return { status: "not_found", valid: false };
    if (!res.ok) throw new Error(`Twilio Verify HTTP ${res.status}`);
    return (await res.json()) as { status?: string; valid?: boolean };
  }

  async send(phoneE164: string) {
    await this.post("Verifications", { To: phoneE164, Channel: this.cfg.channel, Locale: "pt-BR" });
  }

  async check(phoneE164: string, code: string) {
    const r = await this.post("VerificationCheck", { To: phoneE164, Code: code });
    return r.status === "approved";
  }
}

/** Entrega usada pelo app: Twilio quando ligada e configurada, senão o mock. */
export function createOtpDelivery(env: Env = process.env): OtpDelivery {
  const cfg = otpProviderKind(env) === "twilio-verify" ? twilioConfig(env) : null;
  return cfg ? new TwilioVerifyDelivery(cfg) : new MockOtpDelivery();
}
