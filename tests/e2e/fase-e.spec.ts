import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { isolate, newPhone, signUp } from "./helpers";

const status = (page: Page) => page.locator("[role=status]:not(#__next-route-announcer__)");
const devCode = async (page: Page) => (await page.getByTestId("dev-code").locator("strong").textContent())!;
const serious = async (page: Page) => (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze()).violations
  .filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => v.id);

test.describe("Fase E — conta e dados pessoais", () => {
  test("titular corrige nome, muda marketing, baixa os dados, vê aparelhos e troca de número", async ({ page, browser }) => {
    await isolate(page);
    const phone = newPhone();
    await signUp(page, phone, "Ana Teste");
    await page.getByRole("link", { name: "Conta e dados pessoais" }).click();
    await expect(page.getByRole("heading", { name: "Seus dados" })).toBeVisible();
    expect(await serious(page)).toEqual([]);

    await page.getByLabel("Nome").fill("Ana Teste Lima");
    await page.getByRole("button", { name: "Salvar nome" }).click();
    await expect(status(page)).toHaveText("Nome atualizado.");

    await page.getByLabel(/Quero receber novidades/).check();
    await expect(status(page)).toHaveText("Você vai receber novidades.");

    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Baixar arquivo (JSON)" }).click()]);
    expect(download.suggestedFilename()).toMatch(/^juntae-meus-dados-\d{4}-\d{2}-\d{2}\.json$/);
    const data = JSON.parse(await (await download.createReadStream()).toArray().then((c) => Buffer.concat(c).toString("utf8")));
    expect(data.perfil).toMatchObject({ nome: "Ana Teste Lima", marketing: { granted: true } });

    // segundo aparelho entra com código; o primeiro o desconecta
    const ctx2 = await browser.newContext();
    const other = await ctx2.newPage();
    await isolate(other);
    await other.goto("/entrar");
    await other.getByLabel("WhatsApp (com DDD)").fill(phone);
    await other.getByRole("button", { name: "Receber código" }).click();
    await other.getByLabel("Código de 6 dígitos").fill(await devCode(other));
    await other.getByRole("button", { name: "Confirmar" }).click();
    await other.waitForURL(/\/perfil$/);
    await page.reload();
    await expect(page.getByTestId("devices").locator("li")).toHaveCount(2);
    await expect(page.getByTestId("devices").getByText("· este aparelho")).toHaveCount(1);
    await page.getByRole("button", { name: "Desconectar", exact: true }).click();
    await expect(status(page)).toHaveText("Aparelho desconectado.");
    await expect(page.getByTestId("devices").locator("li")).toHaveCount(1);
    expect(await (await other.request.get("/api/conta")).status()).toBe(401);
    await ctx2.close();

    // troca de número
    const next = newPhone();
    await page.getByRole("button", { name: "Trocar número" }).click();
    await page.getByLabel("Número novo (com DDD)").fill(next);
    await page.getByRole("button", { name: "Enviar código" }).click();
    await page.getByLabel("Código de 6 dígitos").fill(await devCode(page));
    await page.getByRole("button", { name: "Confirmar troca" }).click();
    await expect(status(page)).toHaveText("Número trocado. Os outros aparelhos foram desconectados.");
    await expect(page.getByText(`Número verificado: (11) 9••••-${next.slice(-4)}`)).toBeVisible();
    expect(await (await page.request.get("/api/auth/me")).json()).toMatchObject({ authenticated: true });
  });

  test("quem perdeu o número pede recuperação; a equipe aprova e o número muda", async ({ page, browser }) => {
    await isolate(page);
    const oldPhone = newPhone();
    await signUp(page, oldPhone, "Carla Teste");

    const ctx = await browser.newContext();
    const lost = await ctx.newPage();
    await isolate(lost);
    await lost.goto("/entrar");
    await lost.getByRole("link", { name: "Perdi o acesso ao meu número" }).click();
    expect(await serious(lost)).toEqual([]);
    const fresh = newPhone();
    await lost.getByLabel("Número antigo, cadastrado no Juntaê").fill(oldPhone);
    await lost.getByLabel("Nome usado no cadastro").fill("Carla Teste");
    await lost.getByLabel("Número novo (com DDD)").fill(fresh);
    await lost.getByRole("button", { name: "Receber código no número novo" }).click();
    await lost.getByLabel("Código de 6 dígitos").fill(await devCode(lost));
    await lost.getByRole("button", { name: "Enviar pedido" }).click();
    await expect(lost.getByText(/Pedido recebido/)).toBeVisible();

    // admin aprova
    const actx = await browser.newContext();
    const admin = await actx.newPage();
    await isolate(admin);
    await signUp(admin, undefined, "Admin Teste");
    expect((await admin.request.post("/api/dev/equipe", { data: { role: "admin" } })).status()).toBe(200);
    await admin.goto("/admin/usuarios");
    const row = admin.getByRole("region", { name: "Pedidos de recuperação" }).getByRole("row").filter({ hasText: "Carla Teste" });
    await expect(row).toBeVisible();
    await row.getByRole("button", { name: "Aprovar" }).click();
    await expect(status(admin)).toHaveText("Número trocado e sessões encerradas.");

    // a sessão antiga caiu; o número novo entra na conta da Carla
    expect(await (await page.request.get("/api/conta")).status()).toBe(401);
    await lost.goto("/entrar");
    await lost.getByLabel("WhatsApp (com DDD)").fill(fresh);
    await lost.getByRole("button", { name: "Receber código" }).click();
    await lost.getByLabel("Código de 6 dígitos").fill(await devCode(lost));
    await lost.getByRole("button", { name: "Confirmar" }).click();
    await lost.waitForURL(/\/perfil$/);
    await expect(lost.getByRole("heading", { name: "Olá, Carla Teste" })).toBeVisible();
    await ctx.close(); await actx.close();
  });

  test("exclusão exige confirmação, apaga a conta e limpa o aparelho", async ({ page }) => {
    await isolate(page);
    const phone = newPhone();
    await signUp(page, phone, "Davi Teste");
    await page.goto("/perfil/conta");
    await page.getByRole("button", { name: "Quero excluir minha conta" }).click();
    const confirm = page.getByRole("button", { name: "Excluir definitivamente" });
    await page.getByLabel("Para confirmar, digite EXCLUIR").fill("excluir");
    await expect(confirm).toBeDisabled();
    await page.getByLabel("Para confirmar, digite EXCLUIR").fill("EXCLUIR");
    await confirm.click();
    await page.waitForURL(/\/\?conta=excluida$|\/onboarding/);
    expect(await (await page.request.get("/api/auth/me")).json()).toMatchObject({ authenticated: false });
    expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("juntae:")).length)).toBe(0);
    // o número pode criar uma conta nova
    await page.goto("/entrar");
    await page.getByLabel("WhatsApp (com DDD)").fill(phone);
    await page.getByRole("button", { name: "Receber código" }).click();
    await page.getByLabel("Código de 6 dígitos").fill(await devCode(page));
    await page.getByRole("button", { name: "Confirmar" }).click();
    await expect(page.getByLabel("Seu nome")).toBeVisible();
  });
});

test.describe("Fase E — avisos no aparelho e segurança", () => {
  test("admin gera chaves VAPID no próprio navegador; sem chaves, a entrega segue simulada", async ({ page }) => {
    await isolate(page);
    await signUp(page, undefined, "Admin Chaves");
    expect((await page.request.post("/api/dev/equipe", { data: { role: "admin" } })).status()).toBe(200);
    const sent: string[] = [];
    page.on("request", (r) => { if (r.method() === "POST") sent.push(r.url()); });
    await page.goto("/admin/configuracoes");
    await expect(page.getByText(/Desligado: faltam as chaves VAPID/)).toBeVisible();
    await page.getByRole("button", { name: "Gerar chaves" }).click();
    const pub = await page.getByLabel("VAPID_PUBLIC_KEY").inputValue();
    const priv = await page.getByLabel(/VAPID_PRIVATE_KEY/).inputValue();
    expect(pub).toMatch(/^[A-Za-z0-9_-]{87}$/);
    expect(priv).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(sent).toEqual([]); // nada foi enviado ao servidor
    const n = await (await page.request.get("/api/notificacoes")).json();
    expect(n).toMatchObject({ delivery: "simulada", pushPublicKey: null });
    expect((await page.request.post("/api/notificacoes/aparelho", { data: { action: "inscrever", subscription: {} } })).status()).toBe(409);
  });

  test("admin vê a prontidão do ambiente sem valores e gera AUTH_SECRET no navegador", async ({ page }) => {
    await isolate(page);
    await signUp(page, undefined, "Admin Prontidao");
    expect((await page.request.post("/api/dev/equipe", { data: { role: "admin" } })).status()).toBe(200);
    const sent: string[] = [];
    await page.goto("/admin/configuracoes");
    const table = page.getByRole("list", { name: "Itens de configuração" });
    await expect(table).toBeVisible();
    await expect(table.getByText("Segredo de login (AUTH_SECRET)")).toBeVisible();
    await expect(page.getByTestId("readiness-summary")).toContainText("pedem atenção");
    page.on("request", (r) => { if (r.method() === "POST") sent.push(r.url()); });
    await page.getByRole("button", { name: "Gerar AUTH_SECRET" }).click();
    expect(await page.getByLabel(/AUTH_SECRET \(secreto/).inputValue()).toMatch(/^[A-Za-z0-9_-]{64}$/);
    expect(sent).toEqual([]);
  });

  test("cabeçalhos de segurança em produção", async ({ page }) => {
    const res = await page.goto("/");
    const h = res!.headers();
    expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
    expect(h["content-security-policy"]).toContain("object-src 'none'");
    expect(h["x-frame-options"]).toBe("DENY");
    expect(h["strict-transport-security"]).toContain("max-age=");
  });
});
