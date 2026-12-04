import { expect, test } from "@playwright/test";
import { skipOnboarding } from "./helpers";

test("manifest tem ícones 192/512/maskable e modo standalone", async ({ request }) => {
  const res = await request.get("/manifest.webmanifest");
  expect(res.ok()).toBe(true);
  const m = await res.json();
  expect(m.display).toBe("standalone");
  expect(m.lang).toBe("pt-BR");
  const sizes = m.icons.map((i: { sizes: string; purpose: string }) => `${i.sizes}:${i.purpose}`);
  expect(sizes).toEqual(expect.arrayContaining(["192x192:any", "512x512:any", "512x512:maskable"]));
  for (const icon of m.icons) expect((await request.get(icon.src)).ok(), icon.src).toBe(true);
});

test("service worker é versionado, sem cache HTTP e não cacheia áreas privadas", async ({ request }) => {
  const res = await request.get("/sw.js");
  expect(res.ok()).toBe(true);
  expect(res.headers()["cache-control"]).toContain("no-store");
  const src = await res.text();
  expect(src).toMatch(/SW_VERSION = "juntae-sw-v\d+"/);
  for (const p of ["api", "chat", "admin", "scanner", "assinatura"]) expect(src).toContain(p);
});

test("cabeçalhos de segurança básicos", async ({ request }) => {
  const res = await request.get("/");
  expect(res.headers()["x-content-type-options"]).toBe("nosniff");
  expect(res.headers()["x-frame-options"]).toBe("DENY");
  expect(res.headers()["x-powered-by"]).toBeUndefined();
});

test("offline: página visitada abre do cache e rota nova cai no fallback", async ({ page, context, browserName }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-1440" || browserName !== "chromium", "um projeto basta");
  await skipOnboarding(page);
  await page.goto("/");
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload(); // agora controlada pelo SW, a navegação entra no cache
  await expect(page.getByRole("heading", { level: 1, name: "Resultados" })).toBeVisible();
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Resultados" })).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "sem conexão" })).toBeVisible();
  await page.goto("/privacidade").catch(() => {});
  await expect(page.getByText("Você está sem conexão").first()).toBeVisible();
  await context.setOffline(false);
});
