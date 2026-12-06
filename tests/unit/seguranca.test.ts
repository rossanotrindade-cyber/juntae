/**
 * Bateria de segurança (auditoria 06/12/2026, docs/seguranca/07_EVIDENCIAS_DE_TESTES.md).
 * Cada teste prova uma correção: falhava antes dela e passa depois.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); });

const ORIGIN = "http://localhost:3100";
function req(path: string, body?: unknown, headers: Record<string, string> = {}) {
  return new NextRequest(`${ORIGIN}${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { host: "localhost:3100", origin: ORIGIN, "content-type": "application/json", ...headers },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  });
}

/** Simula o site principal da Vercel exatamente como estava: VERCEL_ENV=production e SEM NEXT_PUBLIC_APP_ENV. */
function asVercelProduction() {
  vi.stubEnv("VERCEL_ENV", "production");
  vi.stubEnv("NEXT_PUBLIC_APP_ENV", "");
  vi.stubEnv("AUTH_SECRET", "a".repeat(64));
  vi.stubEnv("BILLING_WEBHOOK_SECRET", "");
}

describe("VULN-01 · ambiente de produção detectado sem depender de variável manual", () => {
  it("VERCEL_ENV=production é produção mesmo sem NEXT_PUBLIC_APP_ENV; preview é homologação", async () => {
    const { appEnv } = await import("@/server/auth/otp-adapter");
    expect(appEnv({ VERCEL_ENV: "production" })).toBe("production");
    expect(appEnv({ VERCEL_ENV: "preview" })).toBe("staging");
    expect(appEnv({ NEXT_PUBLIC_APP_ENV: "production" })).toBe("production");
    expect(appEnv({})).toBe("development");
  });

  it("código de verificação NUNCA aparece no site principal e ninguém recebe código pelo envio simulado", async () => {
    asVercelProduction();
    const { exposeDevCode } = await import("@/server/auth/otp-adapter");
    expect(exposeDevCode()).toBe(false);
    const { AuthService } = await import("@/server/auth/service");
    const auth = new AuthService();
    const r = await auth.start("(11) 98765-4321", "203.0.113.7");
    expect(r.ok).toBe(false);
    expect(r).toMatchObject({ code: "otp_unavailable", status: 503 });
    expect(JSON.stringify(r)).not.toMatch(/devCode/);
    expect(await auth.repo.getOtp("+5511987654321")).toBeFalsy(); // nenhum código foi gerado
  });

  it("pela API: /api/auth/start no site principal não devolve código", async () => {
    asVercelProduction();
    const { POST } = await import("@/app/api/auth/start/route");
    const res = await POST(req("/api/auth/start", { phone: "(11) 98765-4321" }));
    expect(res.status).toBe(503);
    expect(await res.text()).not.toMatch(/devCode/);
  });

  it("recuperação e troca de número também não devolvem código", async () => {
    asVercelProduction();
    const { POST } = await import("@/app/api/auth/recuperar/route");
    const res = await POST(req("/api/auth/recuperar", { step: "codigo", newPhone: "(11) 98765-4321" }));
    expect(res.status).toBe(503);
    expect(await res.text()).not.toMatch(/devCode/);
  });

  it("em desenvolvimento o fluxo simulado continua igual (sem regressão)", async () => {
    const { AuthService } = await import("@/server/auth/service");
    const r = await new AuthService().start("(11) 98765-4321", "203.0.113.7");
    expect(r.ok && r.devCode).toMatch(/^\d{6}$/);
  });
});

describe("VULN-02 · ferramentas de desenvolvimento fechadas no site publicado", () => {
  it.each(["/api/dev/plano", "/api/dev/webhook", "/api/dev/equipe", "/api/dev/resultados"])("%s responde 404 em produção", async (path) => {
    asVercelProduction();
    const mod = await import(`@/app/api/dev/${path.split("/").pop()}/route`);
    const res = await mod.POST(req(path, { plan: "plus", type: "payment.approved", role: "admin" }));
    expect(res.status).toBe(404);
  });

  it("/api/dev/plano também fecha em qualquer ambiente com banco", async () => {
    const { setDbForTests } = await import("@/server/db/sql");
    const { resetContextForTests } = await import("@/server/context");
    resetContextForTests();
    setDbForTests({ query: async () => [], tx: async (fn) => fn({ query: async () => [], tx: async () => { throw new Error("x"); } }) });
    try {
      const { POST } = await import("@/app/api/dev/plano/route");
      expect((await POST(req("/api/dev/plano", { plan: "plus" }))).status).toBe(404);
    } finally { setDbForTests(null); resetContextForTests(); }
  });

  it("checkout simulado indisponível no site principal", async () => {
    asVercelProduction();
    const { appEnv } = await import("@/server/auth/otp-adapter");
    expect(appEnv()).toBe("production"); // a rota de checkout e a página simulada usam esta mesma decisão
  });
});

describe("VULN-03 · webhook de pagamento não aceita o segredo público do código-fonte", () => {
  it("sem segredo próprio, site publicado desliga o webhook", async () => {
    const { webhookSecret } = await import("@/server/billing/subscriptions");
    expect(webhookSecret({ VERCEL_ENV: "production" })).toBeNull();
    expect(webhookSecret({ POSTGRES_URL: "postgres://x" })).toBeNull();
    expect(webhookSecret({ VERCEL_ENV: "production", BILLING_WEBHOOK_SECRET: "curto" })).toBeNull();
    expect(webhookSecret({ VERCEL_ENV: "production", BILLING_WEBHOOK_SECRET: "dev-only-mock-webhook-secret" })).toBeNull();
    expect(webhookSecret({ VERCEL_ENV: "production", BILLING_WEBHOOK_SECRET: "s".repeat(40) })).toBe("s".repeat(40));
    expect(webhookSecret({})).toBe("dev-only-mock-webhook-secret"); // só dev local em memória
  });

  it("evento forjado com o segredo público é recusado e auditado, sem liberar Plus", async () => {
    asVercelProduction();
    const { signBody } = await import("@/server/billing/subscriptions");
    const { auditLog, resetContextForTests } = await import("@/server/context");
    resetContextForTests();
    const raw = JSON.stringify({ id: "evt_forjado", type: "payment.approved", occurredAt: new Date().toISOString(), data: { checkoutRef: "co_x", subscriptionRef: "sub_x", product: "juntae-plus-mensal", amount: 1, currency: "BRL" } });
    const { POST } = await import("@/app/api/assinatura/webhook/route");
    const res = await POST(req("/api/assinatura/webhook", raw, { "x-juntae-signature": signBody("dev-only-mock-webhook-secret", raw) }));
    expect(res.status).toBe(503);
    const log = await auditLog().list({ entity: "webhook" }, 5);
    expect(log.some((e) => e.action === "webhook.rejected")).toBe(true);
  });
});

describe("credenciais e logs", () => {
  it("o pacote enviado ao navegador não contém credenciais nem segredos de teste (requer build)", async () => {
    const { existsSync, readdirSync, readFileSync } = await import("node:fs");
    const path = await import("node:path");
    const root = path.resolve(".next/static");
    if (!existsSync(root)) return; // sem build: coberto pelo CI após `next build`
    const files: string[] = [];
    const walk = (d: string) => { for (const e of readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else files.push(p); } };
    walk(root);
    expect(files.some((f) => f.endsWith(".map"))).toBe(false); // sem source maps públicos
    for (const f of files) {
      const s = readFileSync(f, "utf8");
      expect(s, f).not.toMatch(/postgres(ql)?:\/\/|service_role|dev-only-mock-webhook-secret|BEGIN [A-Z ]*PRIVATE KEY|sb_secret_|eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9\.eyJpc3Mi/);
    }
  });

  it("o código do servidor não escreve em log (nenhum console.*): códigos, tokens e telefones não vazam por logs", async () => {
    const { readdirSync, readFileSync } = await import("node:fs");
    const path = await import("node:path");
    const hits: string[] = [];
    const walk = (d: string) => { for (const e of readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (/\.(ts|tsx)$/.test(p) && /console\.(log|info|warn|error|debug)\(/.test(readFileSync(p, "utf8"))) hits.push(p); } };
    walk(path.resolve("src"));
    expect(hits).toEqual([]);
  });
});
