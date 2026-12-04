import { createHash } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { isolate, signUp } from "./helpers";

/** PNG mínimo cujo hash cai no balde desejado do OCR simulado (0 falha, 1 não é comprovante, 2 ilegível, ≥3 completo). */
function pngForBucket(want: (b: number) => boolean): Buffer {
  const head = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  for (let i = 0; ; i++) {
    const buf = Buffer.from([...head, i & 255, (i >> 8) & 255, 7, 7]);
    if (want(createHash("sha256").update(buf).digest()[0]! % 10)) return buf;
  }
}

const alertOf = (page: Page) => page.locator("[role=alert]:not(#__next-route-announcer__)");
const uid = () => Math.random().toString(36).slice(2, 12);
const megaGame = (id: string, first = 2500) => ({ id, modality: "mega-sena", entry: { kind: "pick", numbers: [3, 14, 25, 36, 47, 58] }, firstContest: first, contestsCount: 1 });

async function becomePlus(page: Page) {
  await page.goto("/perfil");
  await page.getByRole("button", { name: "Simular Plus (teste)" }).click();
  await expect(page.getByTestId("plan-badge")).toHaveText("Plus");
}

test.describe("Fase C", () => {
  test.beforeEach(async ({ page }) => isolate(page));

  test("visitante: jogos e scanner pedem cadastro; APIs protegidas respondem 401", async ({ page }) => {
    await page.goto("/jogos");
    await expect(page.getByRole("link", { name: "Entrar ou criar conta" })).toBeVisible();
    await page.goto("/jogos/scanner");
    await expect(page.getByText("Entre para ler comprovantes")).toBeVisible();
    expect((await page.request.get("/api/jogos")).status()).toBe(401);
    expect((await page.request.get("/api/uso")).status()).toBe(401);
  });

  test("Free: cadastra pela tela, lista com status e bloqueia o 6º jogo no servidor", async ({ page }) => {
    await signUp(page);
    await page.goto("/jogos/novo?modalidade=mega-sena");
    await page.getByLabel("Números marcados").fill("1 2 3 4 5 6");
    await page.getByRole("button", { name: "Salvar jogo" }).click();
    await expect(page).toHaveURL(/\/jogos\?salvo=1/);
    const list = page.getByRole("list", { name: "Seus jogos" });
    await expect(list.getByText("01 02 03 04 05 06")).toBeVisible();
    await expect(list.locator(".badge").first()).not.toHaveText("Conferindo…");
    await expect(page.getByText("1 de 5")).toBeVisible();
    await expect(page.getByText(/eles se perdem/)).toBeVisible();

    for (let i = 0; i < 4; i++) expect((await page.request.post("/api/jogos", { data: { game: megaGame(`api${i}${uid()}`) } })).status()).toBe(201);
    const sixth = await page.request.post("/api/jogos", { data: { game: megaGame(`api9${uid()}`) } });
    expect(sixth.status()).toBe(409);
    expect((await sixth.json()).message).toMatch(/limite de 5 jogos/);

    await page.goto("/jogos/novo?modalidade=mega-sena&numeros=7,8,9,10,11,12");
    await page.getByRole("button", { name: "Salvar jogo" }).click();
    await expect(alertOf(page)).toContainText("limite de 5 jogos");

    // jogos registrados por API não estão neste aparelho: aparecem como "outro aparelho" e podem ser excluídos
    await page.goto("/jogos");
    await expect(page.getByRole("heading", { name: "Jogos guardados em outro aparelho" })).toBeVisible();
    await page.getByRole("button", { name: "Excluir registro" }).first().click();
    await expect(page.getByText("4 de 5")).toBeVisible();

    // excluir o jogo local com confirmação
    await page.getByRole("button", { name: /Excluir jogo de Mega-Sena/ }).click();
    await page.getByRole("button", { name: "Excluir", exact: true }).click();
    await expect(page.getByText("3 de 5")).toBeVisible();
  });

  test("scanner: leitura simulada, revisão de ilegíveis, cota e falha que não conta", async ({ page }) => {
    await signUp(page);
    await page.goto("/jogos/scanner");
    await expect(page.getByTestId("scan-usage")).toHaveText("0 de 3 leituras no mês");

    await page.getByTestId("scanner-file").setInputFiles({ name: "falha.png", mimeType: "image/png", buffer: pngForBucket((b) => b === 0) });
    await expect(alertOf(page)).toContainText("não contou");
    await expect(page.getByTestId("scan-usage")).toHaveText("0 de 3 leituras no mês");

    await page.getByTestId("scanner-file").setInputFiles({ name: "ilegivel.png", mimeType: "image/png", buffer: pngForBucket((b) => b === 2) });
    await expect(page.getByRole("heading", { name: "Revise antes de salvar" })).toBeVisible();
    await expect(page.getByTestId("scan-usage")).toHaveText("1 de 3 leituras no mês");
    await page.getByRole("button", { name: "Salvar jogo" }).click();
    await expect(alertOf(page)).toContainText(/números ilegíveis/);
    const blanks = page.getByLabel(/ilegível, preencha/);
    const n = await blanks.count();
    expect(n).toBe(2);
    // preenche com números ainda não usados na leitura
    const used = new Set((await page.locator(".num-inputs input").evaluateAll((els) => (els as HTMLInputElement[]).map((e) => e.value))).filter(Boolean).map(Number));
    const free = Array.from({ length: 60 }, (_, i) => i + 1).filter((x) => !used.has(x));
    await blanks.first().fill(String(free[0]));
    await page.getByLabel(/ilegível, preencha/).first().fill(String(free[1]));
    await page.getByRole("button", { name: "Salvar jogo" }).click();
    await expect(page).toHaveURL(/\/jogos\?salvo=1/);
    await expect(page.getByText("lido de comprovante")).toBeVisible();

    // tipo falso é recusado antes de consumir cota
    const fake = await page.request.post("/api/scanner", { headers: { "idempotency-key": `fake${uid()}` }, multipart: { imagem: { name: "x.png", mimeType: "image/png", buffer: Buffer.from("<svg/>") } } });
    expect(fake.status()).toBe(415);
    const ok = pngForBucket((b) => b >= 3);
    const k2 = `l2${uid()}`;
    for (const key of [k2, k2, `l3${uid()}`]) {
      await page.request.post("/api/scanner", { headers: { "idempotency-key": key }, multipart: { imagem: { name: "c.png", mimeType: "image/png", buffer: ok } } });
    }
    const over = await page.request.post("/api/scanner", { headers: { "idempotency-key": `l4${uid()}` }, multipart: { imagem: { name: "c.png", mimeType: "image/png", buffer: ok } } });
    expect(over.status()).toBe(429);
    expect((await (await page.request.get("/api/uso")).json()).scans).toEqual({ used: 3, limit: 3 });
  });

  test("estatísticas: janela Free aplicada no servidor; Plus libera histórico e seções", async ({ page }) => {
    await signUp(page);
    const free = await (await page.request.get("/api/estatisticas/mega-sena?janela=30")).json();
    expect(free.window).toBe(20);
    expect(free.plus).toBeNull();
    await page.goto("/analises?modalidade=quina");
    await expect(page.getByTestId("stats-window")).toContainText("Plano Free");
    await expect(page.getByRole("heading", { name: "Mais frequentes" })).toBeVisible();

    await becomePlus(page);
    const plus = await (await page.request.get("/api/estatisticas/mega-sena")).json();
    expect(plus.window).toBe(30);
    expect(plus.plus.pairs).toHaveLength(10);
    await page.goto("/analises");
    await expect(page.getByRole("heading", { name: "Mapa de calor" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Ciclos" })).toBeVisible();
  });

  test("gerador: aleatório livre; filtros e desdobramento exigem Plus; salvar leva ao cadastro", async ({ page }) => {
    await signUp(page);
    await page.goto("/loterias/mega-sena");
    await page.getByRole("tab", { name: "Gerador" }).click();
    await page.getByLabel("Quantidade").selectOption("3");
    await page.getByRole("button", { name: "Gerar", exact: true }).click();
    await expect(page.getByTestId("generated").locator("li")).toHaveCount(3);
    await page.getByRole("button", { name: "Gerar com filtros" }).click();
    await expect(page.getByText("Filtros e desdobramento fazem parte do Plus")).toBeVisible();

    await becomePlus(page);
    await page.goto("/loterias/mega-sena");
    await page.getByRole("tab", { name: "Gerador" }).click();
    await page.getByLabel("Números fixos").fill("10 20");
    await page.getByLabel("Qtde. de pares").fill("4");
    await page.getByRole("button", { name: "Gerar com filtros" }).click();
    await expect(page.getByTestId("generated").locator("li")).toHaveCount(1);
    await expect(page.getByTestId("generated")).toContainText("10");
    await page.getByLabel("Números escolhidos").fill("1 2 3 4 5 6 7");
    await page.getByRole("button", { name: "Desdobrar" }).click();
    await expect(page.getByTestId("generated").locator("li")).toHaveCount(7);
    await expect(page.getByText(/não aumenta a chance/)).toBeVisible();
    await page.getByTestId("generated").getByRole("link", { name: "Salvar" }).first().click();
    await expect(page).toHaveURL(/\/jogos\/novo\?modalidade=mega-sena&numeros=/);
    await expect(page.getByLabel("Números marcados")).toHaveValue("1 2 3 4 5 6");
    await page.getByRole("button", { name: "Salvar jogo" }).click();
    await expect(page).toHaveURL(/\/jogos\?salvo=1/);
    await expect(page.getByText("Backup na nuvem ativo")).toBeVisible();
    const txt = await page.request.get("/api/jogos/exportar?formato=txt");
    expect(txt.status()).toBe(200);
    expect(await txt.text()).toContain("01 02 03 04 05 06");
  });
});
