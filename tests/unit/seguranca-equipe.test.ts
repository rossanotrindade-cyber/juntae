/**
 * Bateria de segurança — equipe, admin, isolamento entre clientes e sessões (auditoria 06/12/2026).
 * Usa as rotas reais com cookies reais (backend em memória, mesmo contrato do banco).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { LEGAL_VERSIONS } from "@/server/auth/policy";

const ORIGIN = "http://localhost:3100";
type Who = { token: string; id: string; proof?: string };

function req(path: string, who?: Who, body?: unknown, method?: string) {
  const cookie = [who ? `jt_session=${who.token}` : "", who?.proof ? `jt_mfa=${who.proof}` : ""].filter(Boolean).join("; ");
  return new NextRequest(`${ORIGIN}${path}`, {
    method: method ?? (body === undefined ? "GET" : "POST"),
    headers: { host: "localhost:3100", origin: ORIGIN, "content-type": "application/json", ...(cookie ? { cookie } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

let ip = 0;
async function signUp(phone: string, name: string): Promise<Who> {
  const { authService } = await import("@/server/auth/service");
  const auth = authService();
  const s = await auth.start(phone, `198.51.100.${++ip}`);
  if (!s.ok || !s.devCode) throw new Error("start");
  const v = await auth.verify(phone, s.devCode);
  if (!v.ok || v.kind !== "signup") throw new Error("verify");
  const r = await auth.completeSignup({ ticket: v.ticket, name, adult: true, termsVersion: LEGAL_VERSIONS.terms, privacyVersion: LEGAL_VERSIONS.privacy });
  if (!r.ok) throw new Error("signup");
  return { token: r.token, id: r.profile.id };
}

async function grant(who: Who, role: "admin" | "supervisor" | "attendant" | "results_operator") {
  const { staffDirectory } = await import("@/server/context");
  await staffDirectory().grant(who.id, role, "teste");
}

/** Cadastra o autenticador e confirma, guardando o comprovante (cookie jt_mfa) em who.proof. */
async function enrollMfa(who: Who) {
  const { POST } = await import("@/app/api/equipe/mfa/route");
  const { totpAt, STEP_MS } = await import("@/server/mfa/totp");
  const start = await (await POST(req("/api/equipe/mfa", who, { action: "iniciar" }))).json();
  const code = totpAt(start.secret, Math.floor(Date.now() / STEP_MS));
  const res = await POST(req("/api/equipe/mfa", who, { action: "confirmar", code }));
  expect(res.status).toBe(200);
  who.proof = res.cookies.get("jt_mfa")?.value;
  return start.secret as string;
}

beforeEach(async () => {
  vi.stubEnv("STAFF_MFA_REQUIRED", "1");
  const { resetContextForTests } = await import("@/server/context");
  const { resetMfaForTests } = await import("@/server/mfa/service");
  resetContextForTests(); resetMfaForTests();
});
afterEach(() => { vi.unstubAllEnvs(); });

describe("TOTP (RFC 6238)", () => {
  it("vetores oficiais do RFC 6238 (SHA-1, 6 dígitos)", async () => {
    const { base32Encode, totpAt } = await import("@/server/mfa/totp");
    const secret = base32Encode(Buffer.from("12345678901234567890"));
    expect(totpAt(secret, Math.floor(59 / 30))).toBe("287082");
    expect(totpAt(secret, Math.floor(1111111109 / 30))).toBe("081804");
    expect(totpAt(secret, Math.floor(2000000000 / 30))).toBe("279037");
  });
  it("segredo fica cifrado e não abre com outra chave", async () => {
    const { sealSecret, openSecret } = await import("@/server/mfa/totp");
    const sealed = sealSecret("JBSWY3DPEHPK3PXP");
    expect(sealed).not.toContain("JBSWY3DPEHPK3PXP");
    expect(openSecret(sealed)).toBe("JBSWY3DPEHPK3PXP");
    expect(openSecret(sealed.slice(0, -2) + "xx")).toBeNull();
    // Etiqueta GCM truncada (4 bytes) é recusada, mesmo sendo prefixo da verdadeira.
    const [v, iv, tag, enc] = sealed.split(".");
    const curta = Buffer.from(tag ?? "", "base64url").subarray(0, 4).toString("base64url");
    expect(openSecret([v, iv, curta, enc].join("."))).toBeNull();
  });
});

describe("VULN-05 · segundo fator obrigatório para a equipe", () => {
  it("administrador sem autenticador confirmado não acessa nenhum dado do painel", async () => {
    const admin = await signUp("(11) 91111-0001", "Ana Admin");
    await grant(admin, "admin");
    const { GET } = await import("@/app/api/admin/[modulo]/route");
    const res = await GET(req("/api/admin/usuarios", admin), { params: Promise.resolve({ modulo: "usuarios" }) });
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe("mfa_required");
  });

  it("com o autenticador confirmado, acessa; o comprovante não vale em outro aparelho", async () => {
    const admin = await signUp("(11) 91111-0002", "Bia Admin");
    await grant(admin, "admin");
    await enrollMfa(admin);
    const { GET } = await import("@/app/api/admin/[modulo]/route");
    const p = { params: Promise.resolve({ modulo: "usuarios" }) };
    expect((await GET(req("/api/admin/usuarios", admin), p)).status).toBe(200);
    // mesmo usuário, outro aparelho (outra sessão) reaproveitando o cookie de comprovante: recusado
    const { authService } = await import("@/server/auth/service");
    const s = await authService().start("(11) 91111-0002", "198.51.100.250");
    const v = await authService().verify("(11) 91111-0002", (s as { devCode: string }).devCode);
    const other: Who = { token: (v as { token: string }).token, id: admin.id, proof: admin.proof };
    expect((await GET(req("/api/admin/usuarios", other), { params: Promise.resolve({ modulo: "usuarios" }) })).status).toBe(403);
  });

  it("código errado 5 vezes bloqueia; o mesmo código não vale duas vezes", async () => {
    const admin = await signUp("(11) 91111-0003", "Cris Admin");
    await grant(admin, "admin");
    const secret = await enrollMfa(admin);
    const { checkMfaCode } = await import("@/server/mfa/service");
    const { totpAt, STEP_MS } = await import("@/server/mfa/totp");
    const used = totpAt(secret, Math.floor(Date.now() / STEP_MS));
    expect((await checkMfaCode(admin.id, used)).ok).toBe(false); // replay
    for (let i = 0; i < 4; i++) await checkMfaCode(admin.id, "000000");
    const blocked = await checkMfaCode(admin.id, totpAt(secret, Math.floor(Date.now() / STEP_MS) + 1));
    expect(blocked).toMatchObject({ ok: false, code: "too_many_attempts" });
  });

  it("ninguém troca o próprio autenticador depois de cadastrado (sessão roubada não substitui o 2º fator)", async () => {
    const admin = await signUp("(11) 91111-0004", "Davi Admin");
    await grant(admin, "admin");
    await enrollMfa(admin);
    const { POST } = await import("@/app/api/equipe/mfa/route");
    const res = await POST(req("/api/equipe/mfa", admin, { action: "iniciar" }));
    expect(res.status).toBe(409);
  });

  it("atendente sem 2º fator não age no chat como equipe", async () => {
    const client = await signUp("(11) 91111-0005", "Eva Cliente");
    const agent = await signUp("(11) 91111-0006", "Fabio Atendente");
    await grant(agent, "attendant");
    const { chatService, poolStore } = await import("@/server/context");
    const [pool] = await poolStore().list(true);
    const c = await chatService().open({ id: client.id, name: "Eva Cliente" }, pool!.id, "Olá", null);
    const { POST } = await import("@/app/api/chat/[id]/acoes/route");
    const res = await POST(req(`/api/chat/${c.id}/acoes`, agent, { action: "claim" }), { params: Promise.resolve({ id: c.id }) });
    expect(res.status).toBe(403);
  });

  it("usuário comum não usa a rota do autenticador da equipe", async () => {
    const user = await signUp("(11) 91111-0007", "Gil Comum");
    const { POST } = await import("@/app/api/equipe/mfa/route");
    expect((await POST(req("/api/equipe/mfa", user, { action: "iniciar" }))).status).toBe(403);
  });
});

describe("VULN-04 · proprietário protegido e desligamento de colaboradores", () => {
  async function setup() {
    vi.stubEnv("BOOTSTRAP_ADMIN_PHONES", "(11) 92222-0001");
    const owner = await signUp("(11) 92222-0001", "Olga Dona");
    const admin = await signUp("(11) 92222-0002", "Paulo Admin");
    const staff = await signUp("(11) 92222-0003", "Rita Atendente");
    await grant(owner, "admin"); await grant(admin, "admin"); await grant(staff, "attendant");
    await enrollMfa(owner); await enrollMfa(admin); await enrollMfa(staff);
    const { POST } = await import("@/app/api/admin/[modulo]/route");
    const act = (who: Who, body: unknown) => POST(req("/api/admin/permissoes", who, body), { params: Promise.resolve({ modulo: "permissoes" }) });
    return { owner, admin, staff, act };
  }

  it("administrador não remove nem rebaixa o proprietário", async () => {
    const { owner, admin, act } = await setup();
    expect((await act(admin, { action: "revogar", userId: owner.id })).status).toBe(403);
    expect((await act(admin, { action: "conceder", userId: owner.id, role: "attendant" })).status).toBe(403);
  });

  it("ninguém altera o próprio papel; só o proprietário cria administradores", async () => {
    const { owner, admin, staff, act } = await setup();
    expect((await act(admin, { action: "conceder", userId: admin.id, role: "supervisor" })).status).toBe(409);
    expect((await act(admin, { action: "conceder", userId: staff.id, role: "admin" })).status).toBe(403);
    expect((await act(owner, { action: "conceder", userId: staff.id, role: "admin" })).status).toBe(200);
  });

  it("atendente não acessa permissões nem a lista de clientes", async () => {
    const { staff, owner, act } = await setup();
    expect((await act(staff, { action: "conceder", userId: staff.id, role: "admin" })).status).toBe(403);
    expect((await act(staff, { action: "revogar", userId: owner.id })).status).toBe(403);
    const { GET } = await import("@/app/api/admin/[modulo]/route");
    expect((await GET(req("/api/admin/usuarios", staff), { params: Promise.resolve({ modulo: "usuarios" }) })).status).toBe(403);
  });

  it("remover da equipe encerra na hora as sessões da pessoa (ex-funcionário perde o acesso)", async () => {
    const { owner, staff, act } = await setup();
    expect((await act(owner, { action: "revogar", userId: staff.id })).status).toBe(200);
    const { GET } = await import("@/app/api/auth/me/route");
    const me = await GET(req("/api/auth/me", staff));
    expect(me.status).toBe(401);
    const { auditLog } = await import("@/server/context");
    expect((await auditLog().list({ entity: "staff" }, 10)).some((e) => e.action === "staff.revoked")).toBe(true);
  });

  it("consulta à lista de clientes fica registrada na auditoria", async () => {
    const { owner } = await setup();
    const { GET } = await import("@/app/api/admin/[modulo]/route");
    await GET(req("/api/admin/usuarios?q=9999", owner), { params: Promise.resolve({ modulo: "usuarios" }) });
    const { auditLog } = await import("@/server/context");
    const e = (await auditLog().list({ entity: "profile" }, 10)).find((x) => x.action === "admin.users_viewed");
    expect(e).toBeTruthy();
    expect(JSON.stringify(e)).not.toContain("9999"); // o termo buscado não vai para o log
  });
});

describe("isolamento entre clientes (usuário A x usuário B) e visitante", () => {
  it("B não lê, não altera e não exclui jogos de A", async () => {
    const a = await signUp("(11) 93333-0001", "Alice Cliente");
    const b = await signUp("(11) 93333-0002", "Bruno Cliente");
    const { POST, GET } = await import("@/app/api/jogos/route");
    const game = { id: "jogo-da-alice-0001", modality: "mega-sena", entry: { kind: "pick", numbers: [1, 2, 3, 4, 5, 6] }, firstContest: 2900, contestsCount: 1 };
    const saved = await POST(req("/api/jogos", a, { game }));
    expect(saved.status).toBe(201);
    expect(JSON.stringify(await (await GET(req("/api/jogos", b))).json())).not.toContain("jogo-da-alice");
    const overwrite = await POST(req("/api/jogos", b, { game: { ...game, entry: { kind: "pick", numbers: [7, 8, 9, 10, 11, 12] } } }));
    expect(overwrite.status).toBe(409);
    const { DELETE } = await import("@/app/api/jogos/[id]/route");
    expect((await DELETE(req(`/api/jogos/${game.id}`, b, undefined, "DELETE"), { params: Promise.resolve({ id: game.id }) })).status).toBe(404);
    expect(JSON.stringify(await (await GET(req("/api/jogos", a))).json())).toContain("jogo-da-alice");
  });

  it("B não abre a conversa de A nem seus anexos; visitante não acessa nada privado", async () => {
    const a = await signUp("(11) 93333-0003", "Carla Cliente");
    const b = await signUp("(11) 93333-0004", "Diego Cliente");
    const { chatService, poolStore } = await import("@/server/context");
    const [pool] = await poolStore().list(true);
    const c = await chatService().open({ id: a.id, name: "Carla Cliente" }, pool!.id, "Olá", null);
    const { GET } = await import("@/app/api/chat/[id]/route");
    expect((await GET(req(`/api/chat/${c.id}`, b), { params: Promise.resolve({ id: c.id }) })).status).toBe(404);
    expect((await GET(req(`/api/chat/${c.id}`), { params: Promise.resolve({ id: c.id }) })).status).toBe(401);
    for (const path of ["/api/jogos", "/api/conta", "/api/conta/dados", "/api/chat", "/api/notificacoes"]) {
      const mod = await import(`@/app${path}/route`);
      expect((await mod.GET(req(path))).status, path).toBe(401);
    }
  });

  it("na fila, o atendente vê só o necessário; mensagens só depois de assumir", async () => {
    const client = await signUp("(11) 93333-0005", "Edu Cliente");
    const agent = await signUp("(11) 93333-0006", "Flora Atendente");
    await grant(agent, "attendant");
    await enrollMfa(agent);
    const { chatService, poolStore } = await import("@/server/context");
    const [pool] = await poolStore().list(true);
    const c = await chatService().open({ id: client.id, name: "Edu Cliente" }, pool!.id, "Olá", null);
    await chatService().post(c.id, { userId: client.id, agent: false, supervisor: false }, "meu pedido particular");
    const { GET } = await import("@/app/api/chat/[id]/route");
    const p = () => ({ params: Promise.resolve({ id: c.id }) });
    const before = await (await GET(req(`/api/chat/${c.id}`, agent), p())).json();
    expect(before.contentHidden).toBe(true);
    expect(JSON.stringify(before)).not.toContain("meu pedido particular");
    await chatService().claim(c.id, { userId: agent.id, agent: true, supervisor: false });
    const after = await (await GET(req(`/api/chat/${c.id}`, agent), p())).json();
    expect(JSON.stringify(after.messages)).toContain("meu pedido particular");
  });
});

describe("sessões e enumeração", () => {
  it("sessão encerrada (sair) deixa de funcionar, inclusive o token antigo", async () => {
    const a = await signUp("(11) 94444-0001", "Gabi Cliente");
    const { POST } = await import("@/app/api/auth/logout/route");
    await POST(req("/api/auth/logout", a, {}));
    const { GET } = await import("@/app/api/jogos/route");
    expect((await GET(req("/api/jogos", a))).status).toBe(401);
  });

  it("VULN-06 · troca de número não serve para descobrir quem é cliente em massa", async () => {
    const a = await signUp("(11) 94444-0002", "Hugo Cliente");
    const { authService } = await import("@/server/auth/service");
    const codes: string[] = [];
    for (let i = 0; i < 8; i++) {
      const r = await authService().startPhoneChange(a.id, `(21) 9${String(8000_0000 + i).padStart(8, "0")}`, "198.51.100.200");
      codes.push(r.ok ? "ok" : r.code);
    }
    expect(codes.slice(5).every((c) => c === "rate_limited")).toBe(true);
  });

  it("tentativas excessivas de código são limitadas", async () => {
    const { authService } = await import("@/server/auth/service");
    const phone = "(11) 94444-0003";
    await authService().start(phone, "198.51.100.201");
    const results: string[] = [];
    for (let i = 0; i < 7; i++) { const r = await authService().verify(phone, "000000"); results.push(r.ok ? "ok" : r.code); }
    expect(results).toContain("too_many_attempts");
    expect(results).not.toContain("ok");
  });
});
