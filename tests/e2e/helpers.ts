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
  "/chat/demo-ms-1", "/perfil", "/entrar", "/termos", "/jogos/conferir", "/planos", "/assinatura/status", "/privacidade", "/offline",
];
