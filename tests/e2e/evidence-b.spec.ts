import { test } from "@playwright/test";
import { skipOnboarding } from "./helpers";

/** Evidências da Fase B (EVIDENCE=1): cadastro, perfil logado e conferidor. */
test.skip(!process.env.EVIDENCE, "defina EVIDENCE=1 para gerar evidências");

test("evidências fase B", async ({ page, request }, info) => {
  const dir = `docs/evidencias/fase-b/${info.project.name}`;
  const shot = (name: string) => page.screenshot({ path: `${dir}/${name}.jpg`, type: "jpeg", quality: 70, fullPage: true });
  await skipOnboarding(page);
  await page.addInitScript(() => { try { localStorage.setItem("juntae:install-dismissed", "1"); } catch {} });
  await page.setExtraHTTPHeaders({ "x-forwarded-for": `10.9.${Math.floor(Math.random() * 200)}.${Math.floor(Math.random() * 200)}` });

  await page.goto("/entrar");
  await page.getByLabel("WhatsApp (com DDD)").fill(`(11) 9${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`);
  await shot("1-entrar-telefone");
  await page.getByRole("button", { name: "Receber código" }).click();
  const code = (await page.getByTestId("dev-code").locator("strong").textContent())!;
  await page.getByLabel("Código de 6 dígitos").fill(code);
  await shot("2-entrar-codigo-mock");
  await page.getByRole("button", { name: "Confirmar" }).click();
  await page.getByLabel("Seu nome").fill("Ana Demonstração");
  await page.getByLabel("Declaro que tenho 18 anos ou mais.").check();
  await page.getByRole("checkbox", { name: /termos de uso/ }).check();
  await shot("3-cadastro-dados");
  await page.getByRole("button", { name: "Criar conta" }).click();
  await page.getByRole("heading", { name: /Olá/ }).waitFor();
  await shot("4-perfil-logado");

  const data = await (await request.get("/api/resultados/mega-sena?limite=3")).json();
  const previous = data.contests[1];
  await page.goto("/jogos/conferir?modalidade=mega-sena");
  await page.getByLabel("Números marcados").fill([...previous.segments[0].values.slice(0, 5), 59, 60].join(" "));
  await page.getByLabel("Concurso inicial").selectOption(String(previous.number));
  await page.getByLabel("Teimosinha (concursos)").selectOption("3");
  await page.getByRole("button", { name: "Conferir" }).click();
  await page.getByRole("region", { name: /Resultado/ }).waitFor();
  await shot("5-conferidor-teimosinha");

  await page.goto("/jogos/conferir?modalidade=loteca");
  await shot("6-conferidor-loteca");
});
