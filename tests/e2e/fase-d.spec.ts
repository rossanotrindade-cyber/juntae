import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { isolate, signUp } from "./helpers";

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
const alertOf = (page: Page) => page.locator("[role=alert]:not(#__next-route-announcer__), [role=status]");

async function person(browser: Browser, name: string, role?: string) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await isolate(page);
  await signUp(page, undefined, name);
  if (role) expect((await page.request.post("/api/dev/equipe", { data: { role } })).status()).toBe(200);
  return { ctx, page };
}

test.describe("Fase D", () => {
  test("admin: 403 sem papel, papéis limitam módulos, admin abre os 10 módulos", async ({ browser }) => {
    const { ctx, page } = await person(browser, "Sem Papel");
    expect((await page.goto("/admin/dashboard"))!.status()).toBe(403);
    expect((await page.request.get("/api/admin/dashboard")).status()).toBe(403);
    await page.request.post("/api/dev/equipe", { data: { role: "attendant" } });
    expect((await page.goto("/admin/atendimento"))!.status()).toBe(200);
    expect((await page.goto("/admin/usuarios"))!.status()).toBe(403);
    expect((await page.request.post("/api/admin/permissoes", { data: { action: "conceder", userId: "x", role: "admin" } })).status()).toBe(403);
    await page.request.post("/api/dev/equipe", { data: { role: "admin" } });
    for (const [slug, heading] of [["dashboard", "Conversões (últimos 30 dias)"], ["usuarios", "Usuários"], ["assinaturas", "Assinaturas"], ["funil", "Funil de conversão"], ["bolao", "Bolões"], ["atendimento", "Fila"], ["resultados", "Monitoramento dos resultados"], ["custos", "Custos operacionais do mês"], ["configuracoes", "Flags"], ["permissoes", "Equipe"]]) {
      expect((await page.goto(`/admin/${slug}`))!.status()).toBe(200);
      await expect(page.getByRole("heading", { name: heading, exact: true })).toBeVisible();
    }
    await page.goto("/admin/dashboard");
    await expect(page.getByRole("heading", { name: "Conversões (últimos 30 dias)" })).toBeVisible();
    const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
    expect(axe.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => v.id)).toEqual([]);
    await ctx.close();
  });

  test("atendimento: cadastro obrigatório, fila dupla com um vencedor, resposta, anexo privado e transferência", async ({ browser, page }) => {
    await isolate(page);
    await page.goto("/chat/demo-ms-1");
    await expect(page.getByText("Cadastro necessário")).toBeVisible();

    const client = await person(browser, "Cliente Teste");
    await client.page.goto("/bolao/demo-ms-1");
    await client.page.getByRole("link", { name: "Falar com atendente" }).click();
    await expect(client.page.getByTestId("chat-state")).toHaveText("Aguardando");
    await client.page.getByLabel("Mensagem").fill("Quero saber como funciona o bolão");
    await client.page.getByRole("button", { name: "Enviar" }).click();
    await expect(client.page.getByText("Quero saber como funciona o bolão")).toBeVisible();
    const convId = ((await (await client.page.request.get("/api/chat")).json()).conversations[0]).id as string;

    const tag = Math.random().toString(36).replace(/[^a-z]/g, "").slice(0, 6);
    const names = [`Atendente Um ${tag}`, `Atendente Dois ${tag}`];
    const ag1 = await person(browser, names[0]!, "attendant");
    const ag2 = await person(browser, names[1]!, "attendant");
    const [r1, r2] = (await Promise.all([ag1, ag2].map((a) => a.page.request.post(`/api/chat/${convId}/acoes`, { data: { action: "claim" } })))) as [Awaited<ReturnType<Page["request"]["post"]>>, Awaited<ReturnType<Page["request"]["post"]>>];
    expect([r1.status(), r2.status()].sort()).toEqual([200, 409]);
    const winner = r1.status() === 200 ? ag1 : ag2;
    const loser = winner === ag1 ? ag2 : ag1;
    expect((await loser.page.request.post(`/api/chat/${convId}`, { data: { text: "intruso" } })).status()).toBe(404);

    await winner.page.goto(`/chat/conversa/${convId}`);
    await winner.page.getByLabel("Mensagem").fill("Olá! Posso ajudar.");
    await winner.page.getByRole("button", { name: "Enviar" }).click();
    await expect(client.page.getByText("Olá! Posso ajudar.")).toBeVisible({ timeout: 10_000 });

    await client.page.getByTestId("chat-file").setInputFiles({ name: "c.png", mimeType: "image/png", buffer: PNG });
    const link = client.page.getByRole("link", { name: "Ver imagem anexada" });
    await expect(link).toBeVisible();
    const href = (await link.getAttribute("href"))!;
    expect((await client.page.request.get(href)).status()).toBe(200);
    const stranger = await person(browser, "Curioso");
    expect((await stranger.page.request.get(href)).status()).toBe(404);
    expect((await stranger.page.request.get(`/api/chat/${convId}`)).status()).toBe(404);
    const fake = await client.page.request.post(`/api/chat/${convId}/anexos`, { multipart: { arquivo: { name: "x.png", mimeType: "image/png", buffer: Buffer.from("<svg/>") } } });
    expect(fake.status()).toBe(415);

    const loserId = (await (await loser.page.request.get("/api/auth/me")).json());
    expect(loserId.authenticated).toBe(true);
    await winner.page.getByLabel("Transferir para").selectOption({ label: loser === ag1 ? names[0]! : names[1]! });
    await winner.page.getByRole("button", { name: "Transferir" }).click();
    await expect(alertOf(winner.page).filter({ hasText: "Conversa transferida." })).toBeVisible();
    expect((await loser.page.request.post(`/api/chat/${convId}`, { data: { text: "assumi" } })).status()).toBe(201);

    await client.page.getByRole("button", { name: "Encerrar" }).click();
    await expect(client.page.getByTestId("chat-state")).toHaveText("Encerrado");
    for (const p of [client, ag1, ag2, stranger]) await p.ctx.close();
  });

  test("assinatura: retorno do checkout não libera; webhook libera; duplicado não duplica; cancelamento e reembolso", async ({ browser }) => {
    const { ctx, page } = await person(browser, "Assinante Teste");
    await page.goto("/planos");
    await page.getByRole("button", { name: "Assinar mensal" }).click();
    await expect(page).toHaveURL(/checkout-simulado\?ref=ck_/);
    const ref = new URL(page.url()).searchParams.get("ref")!;
    await page.getByRole("link", { name: "Voltar ao Juntaê" }).click();
    await expect(page.getByTestId("current-plan")).toHaveText("Free");
    await expect(page.getByText("Ainda não recebemos a confirmação")).toBeVisible();

    expect((await page.request.post("/api/assinatura/webhook", { data: { id: "x" }, headers: { "x-juntae-signature": "0".repeat(64) } })).status()).toBe(401);

    await page.goto(`/assinatura/checkout-simulado?ref=${ref}`);
    await page.getByRole("button", { name: "Simular pagamento aprovado" }).click();
    await expect(page.getByRole("status").filter({ hasText: "applied" })).toBeVisible();
    await page.goto("/assinatura/status");
    await expect(page.getByTestId("current-plan")).toHaveText("Plus");
    await expect(page.getByTestId("sub-status")).toHaveText("Ativa");

    await page.getByRole("button", { name: "Reenviar último evento" }).click();
    await expect(page.getByRole("status").filter({ hasText: "duplicate" })).toBeVisible();
    await page.getByRole("button", { name: "Cancelamento" }).click();
    await expect(page.getByTestId("sub-status")).toHaveText(/Cancelada/);
    await expect(page.getByTestId("current-plan")).toHaveText("Plus");
    await page.getByRole("button", { name: "Reembolso" }).click();
    await expect(page.getByTestId("sub-status")).toHaveText("Reembolsada");
    await expect(page.getByTestId("current-plan")).toHaveText("Free");
    await ctx.close();
  });

  test("notificações opt-in sem duplicar; funil registra eventos sem dados pessoais", async ({ browser }) => {
    const { ctx, page } = await person(browser, "Leitor Teste");
    await page.goto("/perfil");
    await page.getByLabel("Quero ser avisado quando um resultado for publicado").check();
    await page.locator("label.chip", { hasText: "Mega-Sena" }).getByRole("checkbox").check();
    await page.getByRole("button", { name: "Salvar preferências" }).click();
    await expect(page.getByText("Preferências salvas.")).toBeVisible();

    const op = await person(browser, "Operador Teste", "results_operator");
    const n1 = await (await op.page.request.post("/api/admin/resultados", { data: { action: "notificar", modality: "mega-sena" } })).json();
    expect(n1.sent).toBeGreaterThanOrEqual(1);
    const n2 = await (await op.page.request.post("/api/admin/resultados", { data: { action: "notificar", modality: "mega-sena" } })).json();
    expect(n2.sent).toBe(0);
    const inbox = await (await page.request.get("/api/notificacoes")).json();
    expect(inbox.outbox).toHaveLength(1);
    expect(inbox.outbox[0].title).toBe("Resultado da Mega-Sena");

    expect((await page.request.post("/api/eventos", { data: { name: "pagamento_confirmado", anonId: "abcdefgh12" } })).status()).toBe(400);
    expect((await page.request.post("/api/eventos", { data: { name: "plus_visualizado", props: { phone: "11999999999", feature: "teste" } } })).status()).toBe(204);
    await op.page.request.post("/api/dev/equipe", { data: { role: "admin" } });
    const funnel = await (await op.page.request.get("/api/admin/funil?dias=7")).json();
    expect(funnel.funnel.find((f: { step: string }) => f.step === "cadastro_verificado").count).toBeGreaterThanOrEqual(2);
    expect(JSON.stringify(funnel)).not.toContain("11999999999");
    await ctx.close(); await op.ctx.close();
  });
});
