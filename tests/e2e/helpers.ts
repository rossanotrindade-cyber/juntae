import type { Page } from "@playwright/test";

/** Marca o onboarding como visto para testes que não tratam do primeiro acesso. */
export async function skipOnboarding(page: Page) {
  await page.addInitScript(() => {
    try { localStorage.setItem("juntae:onboarding", "pulado"); } catch {}
  });
}

export const PUBLIC_ROUTES = [
  "/", "/instalar", "/loterias/mega-sena", "/loterias/federal", "/loterias/loteca", "/loterias/dupla-sena",
  "/loterias/mais-milionaria", "/loterias/super-sete", "/loterias/dia-de-sorte", "/loterias/timemania",
  "/loterias/lotomania", "/loterias/lotofacil", "/loterias/quina",
  "/jogos", "/jogos/novo", "/jogos/scanner", "/jogos/premios", "/analises", "/bolao", "/bolao/demo-ms-1",
  "/chat/demo-ms-1", "/perfil", "/perfil/conta", "/entrar", "/entrar/recuperar", "/termos", "/jogos/conferir", "/planos", "/assinatura/status", "/privacidade", "/offline",
];

const rnd8 = () => Math.floor(Math.random() * 1e8).toString().padStart(8, "0");
export const newPhone = () => `(11) 9${rnd8()}`;

/** IP distinto por teste (rate limit compartilhado do servidor de teste) e onboarding pulado. */
export async function isolate(page: Page) {
  await skipOnboarding(page);
  await page.addInitScript(() => { try { localStorage.setItem("juntae:install-dismissed", "1"); } catch {} });
  await page.setExtraHTTPHeaders({ "x-forwarded-for": `10.${rnd8().slice(0, 2)}.${rnd8().slice(0, 2)}.${rnd8().slice(0, 2)}` });
}

/** Cadastro completo com OTP mock (código exibido só em desenvolvimento). */
export async function signUp(page: Page, phone = newPhone(), name = "Ana Teste") {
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
  await page.waitForURL(/\/perfil$/);
}
