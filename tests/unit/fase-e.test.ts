/** Fase E: segredo estável entre instâncias, primeiro admin, URL do banco e guarda de Promise. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanUrl } from "@/server/db/sql";

afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); });

describe("segredo de autenticação", () => {
  it("sem AUTH_SECRET, deriva do segredo JWT do Supabase de forma estável (mesmo valor em toda instância)", async () => {
    vi.stubEnv("AUTH_SECRET", "");
    vi.stubEnv("SUPABASE_JWT_SECRET", "x".repeat(40));
    const a = (await import("@/server/auth/crypto")).hmac("session:abc");
    vi.resetModules();
    const b = (await import("@/server/auth/crypto")).hmac("session:abc");
    expect(a).toBe(b);
    vi.stubEnv("SUPABASE_JWT_SECRET", "y".repeat(40));
    vi.resetModules();
    expect((await import("@/server/auth/crypto")).hmac("session:abc")).not.toBe(a);
  });
  it("AUTH_SECRET tem precedência; produção sem segredo falha", async () => {
    vi.stubEnv("AUTH_SECRET", "z".repeat(40));
    vi.stubEnv("SUPABASE_JWT_SECRET", "x".repeat(40));
    const withAuth = (await import("@/server/auth/crypto")).hmac("v");
    vi.stubEnv("AUTH_SECRET", "");
    vi.resetModules();
    expect((await import("@/server/auth/crypto")).hmac("v")).not.toBe(withAuth);
    vi.stubEnv("SUPABASE_JWT_SECRET", "");
    vi.stubEnv("NEXT_PUBLIC_APP_ENV", "production");
    vi.resetModules();
    const { hmac } = await import("@/server/auth/crypto");
    expect(() => hmac("v")).toThrow(/AUTH_SECRET/);
  });
});

describe("primeiro admin do site publicado", () => {
  it("só telefones listados viram admin, uma vez, sem sobrescrever papel existente", async () => {
    vi.stubEnv("BOOTSTRAP_ADMIN_PHONES", "+55 11 98765-4321, lixo ;(21) 99999-0000");
    const { maybeBootstrapAdmin, bootstrapPhones } = await import("@/server/admin/bootstrap");
    const { staffDirectory, auditLog, resetContextForTests } = await import("@/server/context");
    resetContextForTests();
    expect([...bootstrapPhones()].sort()).toEqual(["+5511987654321", "+5521999990000"]);
    const base = { name: "Dono", phoneVerifiedAt: "", adultDeclaredAt: "", termsVersion: "t", privacyVersion: "p", marketingConsent: { granted: false, at: "" }, plan: "free" as const, createdAt: "" };
    expect(await maybeBootstrapAdmin({ ...base, id: "u1", phoneE164: "+5511987654321" })).toBe(true);
    expect(await staffDirectory().roleOf("u1")).toBe("admin");
    expect(await maybeBootstrapAdmin({ ...base, id: "u1", phoneE164: "+5511987654321" })).toBe(false);
    expect(await maybeBootstrapAdmin({ ...base, id: "u2", phoneE164: "+5511900000000" })).toBe(false);
    await staffDirectory().grant("u3", "attendant", "seed");
    expect(await maybeBootstrapAdmin({ ...base, id: "u3", phoneE164: "+5521999990000" })).toBe(false);
    expect(await staffDirectory().roleOf("u3")).toBe("attendant");
    expect((await auditLog().list({ action: "staff.granted.bootstrap" })).length).toBe(1);
  });
});

describe("infra", () => {
  it("URL do banco perde parâmetros de query (ex.: supa=base-pooler.x)", () => {
    expect(cleanUrl("postgres://u:p@h:6543/postgres?sslmode=require&supa=base-pooler.x")).toBe("postgres://u:p@h:6543/postgres");
  });
  it("resposta JSON com Promise esquecida falha alto fora de produção", async () => {
    const { json } = await import("@/server/http");
    expect(() => json({ a: { b: Promise.resolve(1) } })).toThrow(/Promise/);
    expect(json({ a: [1, { b: "ok" }] }).status).toBe(200);
  });
});

describe("Web Push (VAPID)", () => {
  it("só liga com chaves válidas; assina o pedido ao serviço de push", async () => {
    const webpush = (await import("web-push")).default;
    const { pushConfig } = await import("@/server/push/webpush");
    const k = webpush.generateVAPIDKeys();
    expect(pushConfig({})).toBeNull();
    expect(pushConfig({ VAPID_PUBLIC_KEY: k.publicKey, VAPID_PRIVATE_KEY: "curta" })).toBeNull();
    expect(pushConfig({ VAPID_PUBLIC_KEY: k.publicKey, VAPID_PRIVATE_KEY: k.privateKey, VAPID_SUBJECT: "ftp://x" })).toBeNull();
    const cfg = pushConfig({ VAPID_PUBLIC_KEY: k.publicKey, VAPID_PRIVATE_KEY: k.privateKey, VAPID_SUBJECT: "mailto:contato@exemplo.com" })!;
    expect(cfg.publicKey).toBe(k.publicKey);
    // inscrição com chave ECDH real de um "navegador": a biblioteca cifra e assina com as nossas chaves
    const { createECDH, randomBytes } = await import("node:crypto");
    const browser = createECDH("prime256v1"); browser.generateKeys();
    const sub = { endpoint: "https://fcm.googleapis.com/fcm/send/abc", keys: { p256dh: browser.getPublicKey().toString("base64url"), auth: randomBytes(16).toString("base64url") } };
    const req = webpush.generateRequestDetails(sub, JSON.stringify({ title: "t" }), { vapidDetails: cfg, TTL: 60 });
    expect(req.endpoint).toBe(sub.endpoint);
    expect(String(req.headers.Authorization)).toMatch(/^vapid t=.+, k=/);
    expect(req.headers["Content-Encoding"]).toBe("aes128gcm");
  });

  it("aceita só inscrições de serviços de push conhecidos, com chaves no formato certo", async () => {
    const { validateSubscription } = await import("@/server/push/webpush");
    const keys = { p256dh: "B".repeat(87), auth: "a".repeat(22) };
    expect(validateSubscription({ endpoint: "https://fcm.googleapis.com/fcm/send/x", keys })).not.toBeNull();
    expect(validateSubscription({ endpoint: "https://web.push.apple.com/QK", keys })).not.toBeNull();
    expect(validateSubscription({ endpoint: "https://wns2-par02p.notify.windows.com/w/?token=1", keys })).not.toBeNull();
    for (const endpoint of ["http://fcm.googleapis.com/x", "https://evil.example.com/x", "https://fcm.googleapis.com.evil.com/x", "https://fcm.googleapis.com:8443/x", "https://u:p@fcm.googleapis.com/x", "https://169.254.169.254/latest"]) {
      expect(validateSubscription({ endpoint, keys })).toBeNull();
    }
    expect(validateSubscription({ endpoint: "https://fcm.googleapis.com/x", keys: { p256dh: "curta", auth: keys.auth } })).toBeNull();
    expect(validateSubscription(null)).toBeNull();
  });
});

describe("prontidão do ambiente", () => {
  const TWILIO = { OTP_PROVIDER: "twilio-verify", TWILIO_ACCOUNT_SID: "AC" + "1".repeat(32), TWILIO_AUTH_TOKEN: "t".repeat(32), TWILIO_VERIFY_SERVICE_SID: "VA" + "2".repeat(32) };
  const VAPID = { VAPID_PUBLIC_KEY: "B" + "a".repeat(86), VAPID_PRIVATE_KEY: "c".repeat(43), VAPID_SUBJECT: "mailto:contato@juntae.app" };
  it("ambiente vazio: banco, login e push pendentes; nada de valores na saída", async () => {
    vi.stubEnv("BOOTSTRAP_ADMIN_PHONES", "");
    const { environmentReadiness } = await import("@/server/admin/readiness");
    const items = environmentReadiness({});
    const st = Object.fromEntries(items.map((i) => [i.key, i.status]));
    expect(st).toMatchObject({ db: "pendente", auth: "pendente", push: "pendente", bootstrap: "atencao", appenv: "atencao", billing: "atencao", otp: "pendente" });
  });
  it("produção configurada: tudo pronto e nenhum segredo vaza no texto", async () => {
    vi.stubEnv("BOOTSTRAP_ADMIN_PHONES", "(51) 98765-1111");
    const { environmentReadiness } = await import("@/server/admin/readiness");
    const env = { POSTGRES_URL: "postgres://u:senha-super@h/db", AUTH_SECRET: "s".repeat(64), CRON_SECRET: "k".repeat(40), NEXT_PUBLIC_APP_ENV: "production", BILLING_WEBHOOK_SECRET: "whsec-" + "x".repeat(40), ...VAPID, ...TWILIO };
    const items = environmentReadiness(env);
    expect(items.every((i) => i.status === "ok")).toBe(true);
    const text = JSON.stringify(items);
    for (const v of [env.POSTGRES_URL, "senha-super", env.AUTH_SECRET, env.BILLING_WEBHOOK_SECRET, VAPID.VAPID_PRIVATE_KEY, VAPID.VAPID_PUBLIC_KEY, "98765", TWILIO.TWILIO_AUTH_TOKEN, TWILIO.TWILIO_ACCOUNT_SID, TWILIO.TWILIO_VERIFY_SERVICE_SID]) expect(text).not.toContain(v);
  });
  it("segredo derivado do Supabase é 'atenção' e AUTH_SECRET curto é 'pendente'", async () => {
    const { environmentReadiness } = await import("@/server/admin/readiness");
    expect(environmentReadiness({ SUPABASE_JWT_SECRET: "j".repeat(40) }).find((i) => i.key === "auth")?.status).toBe("atencao");
    expect(environmentReadiness({ AUTH_SECRET: "curto" }).find((i) => i.key === "auth")?.status).toBe("pendente");
  });
  it("Twilio: chaves sem OTP_PROVIDER pedem atenção; OTP_PROVIDER sem chaves válidas não conta como ligado", async () => {
    const { environmentReadiness } = await import("@/server/admin/readiness");
    const { OTP_PROVIDER: _, ...keys } = TWILIO;
    const st = (env: Record<string, string>) => Object.fromEntries(environmentReadiness(env).map((i) => [i.key, i.status]));
    expect(st(keys)).toMatchObject({ otp: "atencao", appenv: "atencao" });
    expect(st({ NEXT_PUBLIC_APP_ENV: "production" })).toMatchObject({ otp: "pendente", appenv: "atencao" });
    expect(st({ ...TWILIO, TWILIO_VERIFY_SERVICE_SID: "errado" })).toMatchObject({ otp: "pendente" });
  });
});
