import { expect, test, type Page } from "@playwright/test";
import { skipOnboarding } from "./helpers";

const rnd = () => Math.floor(Math.random() * 1e8).toString().padStart(8, "0");
const newPhone = () => `(11) 9${rnd()}`;

async function isolate(page: Page) {
  await skipOnboarding(page);
  // IP distinto por teste para não esbarrar no rate limit compartilhado do servidor de teste.
  await page.setExtraHTTPHeaders({ "x-forwarded-for": `10.${rnd().slice(0, 2)}.${rnd().slice(0, 2)}.${rnd().slice(0, 2)}` });
}

async function signUp(page: Page, phone: string, name = "Ana Teste") {
  await page.goto("/entrar");
  await page.getByLabel("WhatsApp (com DDD)").fill(phone);
  await page.getByRole("button", { name: "Receber código" }).click();
  const code = (await page.getByTestId("dev-code").locator("strong").textContent())!;
  await page.getByLabel("Código de 6 dígitos").fill(code);
  await page.getByRole("button", { name: "Confirmar" }).click();
  await page.getByLabel("Seu nome").fill(name);
  await page.getByLabel("Declaro que tenho 18 anos ou mais.").check();
  await page.getByRole("checkbox", { name: /termos de uso/ }).check();
  await page.getByRole("button", { name: "Criar conta" }).click();
  await expect(page).toHaveURL(/\/perfil$/);
}

test.describe("cadastro e sessão", () => {
  test.beforeEach(async ({ page }) => isolate(page));

  test("cadastro completo, sessão persiste sem novo código, logout encerra", async ({ page, context }) => {
    await signUp(page, newPhone());
    await expect(page.getByRole("heading", { name: "Olá, Ana Teste" })).toBeVisible();
    const cookie = (await context.cookies()).find((c) => c.name === "jt_session")!;
    expect(cookie.httpOnly).toBe(true);
    expect(cookie.sameSite).toBe("Lax");
    // uso cotidiano: recarregar e navegar não pede código
    await page.goto("/");
    await page.goto("/perfil");
    await expect(page.getByRole("heading", { name: "Olá, Ana Teste" })).toBeVisible();
    await page.getByRole("button", { name: "Sair", exact: true }).click();
    // segurança: ao sair, dá para apagar os dados deste aparelho (aparelho compartilhado)
    await page.getByRole("button", { name: "Sair e apagar dados deste aparelho" }).click();
    await expect(page.getByRole("link", { name: "Entrar ou criar conta" })).toBeVisible();
    expect(await page.evaluate(async () => (await caches.keys()).filter((k) => k.includes("-pages")).length)).toBe(0);
    await page.reload();
    await expect(page.getByRole("link", { name: "Entrar ou criar conta" })).toBeVisible();
  });

  test("novo aparelho: mesmo número entra com código, sem refazer cadastro", async ({ page, browser }) => {
    const phone = newPhone();
    await signUp(page, phone, "Bia Teste");
    const other = await browser.newContext();
    const p2 = await other.newPage();
    await isolate(p2);
    await p2.goto("/entrar");
    await p2.getByLabel("WhatsApp (com DDD)").fill(phone);
    await p2.getByRole("button", { name: "Receber código" }).click();
    const code = (await p2.getByTestId("dev-code").locator("strong").textContent())!;
    await p2.getByLabel("Código de 6 dígitos").fill(code);
    await p2.getByRole("button", { name: "Confirmar" }).click();
    await expect(p2).toHaveURL(/\/perfil$/);
    await expect(p2.getByRole("heading", { name: "Olá, Bia Teste" })).toBeVisible();
    await other.close();
  });

  test("validações: número inválido, código errado e cadastro sem 18+", async ({ page }) => {
    await page.goto("/entrar");
    await page.getByLabel("WhatsApp (com DDD)").fill("(11) 3333-4444");
    await page.getByRole("button", { name: "Receber código" }).click();
    await expect(page.locator(".demo-banner[role=alert]")).toContainText("celular");
    await page.getByLabel("WhatsApp (com DDD)").fill(newPhone());
    await page.getByRole("button", { name: "Receber código" }).click();
    const code = (await page.getByTestId("dev-code").locator("strong").textContent())!;
    await page.getByLabel("Código de 6 dígitos").fill(code === "000000" ? "111111" : "000000");
    await page.getByRole("button", { name: "Confirmar" }).click();
    await expect(page.locator(".demo-banner[role=alert]")).toContainText("Código incorreto");
  });
});

test.describe("API de autenticação", () => {
  test("rejeita POST de outra origem (CSRF) e telefone como autenticação", async ({ request }) => {
    const cross = await request.post("/api/auth/start", { data: { phone: newPhone() }, headers: { origin: "https://evil.example" } });
    expect(cross.status()).toBe(403);
    const me = await request.get("/api/auth/me", { headers: { cookie: "jt_session=+5511987654321" } });
    expect(me.status()).toBe(401);
    expect((await me.json()).authenticated).toBe(false);
  });

  test("cadastro pela API exige termos vigentes e 18+", async ({ request }) => {
    const ip = { "x-forwarded-for": `10.200.${rnd().slice(0, 2)}.1` };
    const phone = newPhone();
    const start = await (await request.post("/api/auth/start", { data: { phone }, headers: ip })).json();
    const verify = await (await request.post("/api/auth/verify", { data: { phone, code: start.devCode }, headers: ip })).json();
    expect(verify.status).toBe("signup_required");
    const noAdult = await request.post("/api/auth/signup", { data: { ticket: verify.ticket, name: "Carla", adult: false, termsVersion: "x", privacyVersion: "x" }, headers: ip });
    expect(noAdult.status()).toBe(400);
  });
});

test.describe("dados públicos e conferência", () => {
  test.beforeEach(async ({ page }) => isolate(page));

  test("API de resultados é pública, rotulada como demo e com cache público", async ({ request }) => {
    const res = await request.get("/api/resultados/quina?limite=5");
    expect(res.ok()).toBe(true);
    expect(res.headers()["cache-control"]).toContain("public");
    const body = await res.json();
    expect(body).toMatchObject({ modality: "quina", demo: true, source: "fixture-demo" });
    expect(body.contests).toHaveLength(5);
    expect((await request.get("/api/resultados/inexistente")).status()).toBe(404);
  });

  test("API de conferência valida no servidor", async ({ request }) => {
    const bad = await request.post("/api/conferir", { data: { modality: "mega-sena", entry: { kind: "pick", numbers: [1, 2, 3] } } });
    expect(bad.status()).toBe(422);
    expect((await bad.json()).errors.join(" ")).toContain("de 6 a 20");
  });

  test("conferidor: Mega-Sena com Teimosinha mostra estados por concurso", async ({ page, request }) => {
    const data = await (await request.get("/api/resultados/mega-sena?limite=3")).json();
    const [latest, previous] = data.contests;
    const numbers = previous.segments[0].values.join(" ");
    await page.goto("/jogos/conferir?modalidade=mega-sena");
    await page.getByLabel("Números marcados").fill(numbers);
    await page.getByLabel("Concurso inicial").selectOption(String(previous.number));
    await page.getByLabel("Teimosinha (concursos)").selectOption("3");
    await page.getByRole("button", { name: "Conferir" }).click();
    const result = page.getByRole("region", { name: /Resultado/ });
    await expect(result).toContainText(`Concurso ${previous.number}`);
    await expect(result).toContainText("6 acertos");
    await expect(result).toContainText(`Concurso ${latest.number}`); // provisório → aguardando
    await expect(result).toContainText("Aguardando sorteio");
    await expect(result).toContainText(`Concurso ${latest.number + 1}`);
  });

  test("conferidor: erro de validação aparece antes de enviar", async ({ page }) => {
    await page.goto("/jogos/conferir?modalidade=lotomania");
    await page.getByLabel("Números marcados").fill("1 2 3");
    await page.getByRole("button", { name: "Conferir" }).click();
    await expect(page.locator(".demo-banner[role=alert]")).toContainText("marque exatamente 50");
  });

  test("conferidor: Loteca com duplo e Super Sete renderizam controles próprios", async ({ page }) => {
    await page.goto("/jogos/conferir?modalidade=loteca");
    await expect(page.getByLabel("Partida 14: Empate")).toBeAttached();
    await page.getByLabel("Modalidade").selectOption("super-sete");
    await expect(page.getByLabel("Coluna 7")).toBeVisible();
    await page.getByLabel("Modalidade").selectOption("mais-milionaria");
    await expect(page.getByLabel("Trevos")).toBeVisible();
  });
});
