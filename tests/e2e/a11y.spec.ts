import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { skipOnboarding } from "./helpers";

const ROUTES = ["/", "/loterias/mega-sena", "/loterias/loteca", "/jogos", "/jogos/novo", "/jogos/scanner", "/analises", "/bolao", "/perfil", "/planos", "/instalar", "/entrar", "/jogos/conferir"];

for (const theme of ["light", "dark"] as const) {
  for (const route of ROUTES) {
    test(`axe WCAG A/AA sem violações graves: ${route} (${theme})`, async ({ page }, testInfo) => {
      test.skip(testInfo.project.name === "android" && theme === "dark", "varredura escura em 2 larguras basta");
      await skipOnboarding(page);
      await page.addInitScript((t) => { try { localStorage.setItem("juntae:theme", t); } catch {} }, theme);
      await page.goto(route);
      const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
      const serious = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
      expect(serious.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
    });
  }
}

test("onboarding acessível", async ({ page }) => {
  await page.goto("/onboarding");
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(results.violations.filter((v) => v.impact === "serious" || v.impact === "critical")).toEqual([]);
});

test("link para pular conteúdo funciona por teclado", async ({ page }) => {
  await skipOnboarding(page);
  await page.goto("/planos");
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "Pular para o conteúdo" });
  await expect(skip).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("#conteudo")).toBeFocused();
});
