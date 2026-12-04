import { expect, test } from "@playwright/test";
import { skipOnboarding } from "./helpers";

test.beforeEach(async ({ page }) => skipOnboarding(page));

test("modo escuro e tamanho de fonte persistem entre páginas", async ({ page }) => {
  await page.goto("/perfil");
  await page.getByRole("radio", { name: "Escuro" }).check();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.getByRole("radio", { name: "Fonte grande" }).check();
  await expect(page.locator("html")).toHaveAttribute("data-font-scale", "lg");
  const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(bg).toBe("rgb(15, 23, 42)");
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.locator("html")).toHaveAttribute("data-font-scale", "lg");
  await page.goto("/perfil");
  await page.getByRole("radio", { name: "Automático" }).check();
  await expect(page.locator("html")).not.toHaveAttribute("data-theme", /.+/);
});

test("preferência de sistema escura é respeitada sem escolha explícita", async ({ browser }) => {
  const ctx = await browser.newContext({ colorScheme: "dark" });
  const page = await ctx.newPage();
  await skipOnboarding(page);
  await page.goto("/");
  const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(bg).toBe("rgb(15, 23, 42)");
  await ctx.close();
});

test("favoritar modalidade aparece na Home", async ({ page }) => {
  await page.goto("/loterias/quina");
  await page.getByRole("button", { name: /Favoritar/ }).click();
  await expect(page.getByRole("button", { name: /Favorita/ })).toHaveAttribute("aria-pressed", "true");
  await page.goto("/");
  await expect(page.locator(".chips").getByRole("link", { name: /Quina/ })).toBeVisible();
});
