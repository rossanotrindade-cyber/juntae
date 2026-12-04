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
    vi.stubEnv("BOOTSTRAP_ADMIN_PHONES", "+5511987654321, lixo ,+5521999990000");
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
