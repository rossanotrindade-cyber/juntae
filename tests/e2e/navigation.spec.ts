import { expect, test } from "@playwright/test";
import { PUBLIC_ROUTES, skipOnboarding } from "./helpers";

test.describe("primeiro acesso", () => {
  test("visitante vê o onboarding pulável e explora sem cadastro", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/onboarding$/);
    await expect(page.getByRole("heading", { name: "Resultados em um só lugar" })).toBeVisible();
    await page.getByRole("button", { name: "Próximo" }).click();
    await expect(page.getByRole("heading", { name: "Fotografe e confira" })).toBeVisible();
    await page.getByRole("button", { name: "Pular apresentação" }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole("heading", { level: 1, name: "Resultados" })).toBeVisible();
    // Convite de instalação é pulável e não volta a insistir.
    const invite = page.getByRole("complementary", { name: "Tenha o Juntaê na tela inicial" });
    await expect(invite).toBeVisible();
    await invite.getByRole("button", { name: "Agora não" }).click();
    await expect(invite).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole("heading", { level: 1, name: "Resultados" })).toBeVisible();
    await expect(invite).toHaveCount(0);
  });
});

test.describe("rotas e navegação", () => {
  test.beforeEach(async ({ page }) => skipOnboarding(page));

  for (const route of PUBLIC_ROUTES) {
    test(`${route} carrega, tem h1 e não rola na horizontal`, async ({ page }) => {
      const res = await page.goto(route);
      expect(res?.status()).toBe(200);
      await expect(page.locator("h1").first()).toBeVisible();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow).toBeLessThanOrEqual(0);
    });
  }

  test("navegação principal com 5 itens e item ativo", async ({ page, viewport }) => {
    await page.goto("/jogos");
    const desktop = (viewport?.width ?? 0) >= 1024;
    const nav = page.getByRole("navigation", { name: desktop ? "Navegação principal" : "Navegação principal (rodapé)", exact: true });
    await expect(nav).toBeVisible();
    await expect(nav.getByRole("link")).toHaveText(desktop ? [/Juntaê/, "Início", "Jogos", "Análises", "Bolão", "Perfil"] : ["Início", "Jogos", "Análises", "Bolão", "Perfil"]);
    await expect(nav.getByRole("link", { name: "Jogos" })).toHaveAttribute("aria-current", "page");
    await nav.getByRole("link", { name: "Análises" }).click();
    await expect(page).toHaveURL(/\/analises$/);
    await expect(nav.getByRole("link", { name: "Análises" })).toHaveAttribute("aria-current", "page");
  });

  test("alvos de toque da navegação têm pelo menos 44 px", async ({ page, viewport }) => {
    await page.goto("/");
    const desktop = (viewport?.width ?? 0) >= 1024;
    const links = page.locator(desktop ? ".side-nav .nav-link" : ".bottom-nav .nav-link");
    for (const box of await links.evaluateAll((els) => els.map((e) => e.getBoundingClientRect()))) {
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.width).toBeGreaterThanOrEqual(44);
    }
  });

  test("dados fictícios são identificados", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator(".topbar .badge--demo")).toHaveText(/Dados fictícios/);
    await expect(page.getByRole("note").first()).toContainText("fictícios");
  });

  test("resultado provisório e rateio pendente nunca aparecem como definitivos", async ({ page }) => {
    await page.goto("/loterias/mega-sena");
    await expect(page.getByText("Resultado provisório").first()).toBeVisible();
    await expect(page.getByText("Rateio ainda não disponível")).toBeVisible();
    await page.goto("/loterias/quina");
    await expect(page.getByText("Aguardando rateio").first()).toBeVisible();
  });

  test("abas da modalidade funcionam por teclado", async ({ page }) => {
    await page.goto("/loterias/lotofacil");
    const first = page.getByRole("tab", { name: "Resultados" });
    await first.focus();
    await page.keyboard.press("ArrowRight");
    const stats = page.getByRole("tab", { name: "Estatísticas" });
    await expect(stats).toBeFocused();
    await expect(stats).toHaveAttribute("aria-selected", "true");
    await expect(page.getByText(/Janela: últimos 20 concursos/)).toBeVisible();
    await page.keyboard.press("End");
    await expect(page.getByRole("tab", { name: "Meus jogos" })).toHaveAttribute("aria-selected", "true");
  });

  test("modalidades específicas renderizam seus segmentos", async ({ page }) => {
    await page.goto("/loterias/dupla-sena");
    await expect(page.getByText("1º sorteio").first()).toBeVisible();
    await expect(page.getByText("2º sorteio").first()).toBeVisible();
    await page.goto("/loterias/mais-milionaria");
    await expect(page.getByText("Trevos").first()).toBeVisible();
    await page.goto("/loterias/federal");
    await expect(page.getByText("1º prêmio").first()).toBeVisible();
    await page.goto("/loterias/loteca");
    await expect(page.getByRole("table").first()).toContainText("Partida");
    await page.goto("/loterias/super-sete");
    await expect(page.getByLabel("Coluna 1:", { exact: false }).first()).toBeVisible();
  });

  test("planos mostram preços e periodicidade corretos; checkout só simulado em desenvolvimento", async ({ page }) => {
    await page.goto("/planos");
    await expect(page.getByText("R$ 19,90")).toBeVisible();
    await expect(page.getByText("R$ 119,90")).toBeVisible();
    await expect(page.getByText(/equivale a R\$ 9,99\/mês/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Assinar anual" })).toBeEnabled();
    await expect(page.getByText("Pagamento simulado neste ambiente de desenvolvimento. Nenhuma cobrança é feita.").first()).toBeVisible();
  });

  test("bolão sem checkout; atendimento simulado em desenvolvimento e com cadastro obrigatório", async ({ page }) => {
    await page.goto("/bolao/demo-ms-1");
    await expect(page.getByText(/R\$/)).toHaveCount(0);
    await expect(page.getByText("Atendimento simulado neste ambiente de desenvolvimento. Exige cadastro verificado.")).toBeVisible();
    await page.goto("/chat/demo-ms-1");
    await expect(page.getByText("Cadastro necessário")).toBeVisible();
  });

  test("admin sem papel recebe 403", async ({ request }) => {
    for (const path of ["/admin", "/admin/dashboard", "/admin/usuarios"]) {
      const res = await request.get(path);
      expect(res.status(), path).toBe(403);
    }
  });

  test("rota inexistente mostra estado de erro", async ({ page }) => {
    const res = await page.goto("/loterias/inexistente");
    expect(res?.status()).toBe(404);
    await expect(page.getByText("Página não encontrada")).toBeVisible();
  });
});
