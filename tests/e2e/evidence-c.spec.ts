import { createHash } from "node:crypto";
import { test, type Page } from "@playwright/test";
import { isolate, signUp } from "./helpers";

/** Evidências da Fase C (EVIDENCE=1): jogos, scanner simulado, análises e gerador, Free e Plus. */
test.skip(!process.env.EVIDENCE, "defina EVIDENCE=1 para gerar evidências");

function png(want: (b: number) => boolean): Buffer {
  for (let i = 0; ; i++) {
    const buf = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, i & 255, (i >> 8) & 255, 3, 3]);
    if (want(createHash("sha256").update(buf).digest()[0]! % 10)) return buf;
  }
}

test("evidências fase C", async ({ page }, info) => {
  test.setTimeout(90_000);
  const dir = `docs/evidencias/fase-c/${info.project.name}`;
  const shot = (name: string, p: Page = page) => p.screenshot({ path: `${dir}/${name}.jpg`, type: "jpeg", quality: 70, fullPage: true });
  await isolate(page);
  await signUp(page, undefined, "Ana Demonstração");

  await page.goto("/jogos/novo?modalidade=mega-sena&numeros=5,12,23,34,45,56");
  await shot("01-cadastrar-jogo");
  await page.getByRole("button", { name: "Salvar jogo" }).click();
  await page.waitForURL(/salvo=1/);
  await page.getByRole("list", { name: "Seus jogos" }).waitFor();
  await page.waitForTimeout(400);
  await shot("02-meus-jogos-free");

  await page.goto("/jogos/scanner");
  await page.getByTestId("scan-usage").waitFor();
  await shot("03-scanner");
  await page.getByTestId("scanner-file").setInputFiles({ name: "c.png", mimeType: "image/png", buffer: png((b) => b === 2) });
  await page.getByRole("heading", { name: "Revise antes de salvar" }).waitFor();
  await shot("04-scanner-revisao-ilegiveis");

  await page.goto("/analises?modalidade=mega-sena");
  await page.getByRole("heading", { name: "Mais frequentes" }).waitFor();
  await shot("05-analises-free");

  await page.goto("/loterias/mega-sena");
  await page.getByRole("tab", { name: "Gerador" }).click();
  await page.getByRole("button", { name: "Gerar", exact: true }).click();
  await page.getByTestId("generated").waitFor();
  await page.getByRole("button", { name: "Gerar com filtros" }).click();
  await page.getByText("Filtros e desdobramento fazem parte do Plus").waitFor();
  await shot("06-gerador-free");

  await page.goto("/perfil");
  await page.getByRole("button", { name: "Simular Plus (teste)" }).click();
  await page.getByTestId("plan-badge").filter({ hasText: "Plus" }).waitFor();
  await shot("07-perfil-plus-dev");

  await page.goto("/analises?modalidade=mega-sena");
  await page.getByRole("heading", { name: "Mapa de calor" }).waitFor();
  await shot("08-analises-plus");

  await page.goto("/loterias/mega-sena");
  await page.getByRole("tab", { name: "Gerador" }).click();
  await page.getByLabel("Números escolhidos").fill("4 9 17 28 33 41 52");
  await page.getByRole("button", { name: "Desdobrar" }).click();
  await page.getByTestId("generated").waitFor();
  await shot("09-gerador-plus-desdobramento");

  await page.goto("/jogos");
  await page.getByText("Backup na nuvem ativo").waitFor();
  await shot("10-meus-jogos-plus");
});
