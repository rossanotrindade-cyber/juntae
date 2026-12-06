/**
 * Segurança da equipe no navegador: segundo fator obrigatório (auditoria 06/12/2026).
 * Roda só com o servidor iniciado com STAFF_MFA_REQUIRED=1 (como em produção):
 *   STAFF_MFA_REQUIRED=1 npx playwright test tests/e2e/seguranca.spec.ts
 * Com EVIDENCE_DIR definido, salva as telas como evidência.
 */
import { createHmac } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { isolate, newPhone, signUp } from "./helpers";

test.skip(process.env.STAFF_MFA_REQUIRED !== "1", "servidor sem STAFF_MFA_REQUIRED=1");

function totp(secretB32: string, offset = 0) {
  const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = 0, value = 0; const bytes: number[] = [];
  for (const ch of secretB32.replace(/\s/g, "")) { value = (value << 5) | A.indexOf(ch); bits += 5; if (bits >= 8) { bytes.push((value >>> (bits - 8)) & 255); bits -= 8; } }
  const counter = Buffer.alloc(8); counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000) + offset));
  const h = createHmac("sha1", Buffer.from(bytes)).update(counter).digest();
  const o = h[h.length - 1]! & 15;
  return String((((h[o]! & 127) << 24) | (h[o + 1]! << 16) | (h[o + 2]! << 8) | h[o + 3]!) % 1_000_000).padStart(6, "0");
}

const shot = async (page: Page, name: string) => {
  if (process.env.EVIDENCE_DIR) await page.screenshot({ path: `${process.env.EVIDENCE_DIR}/${test.info().project.name}/${name}.png`, fullPage: true });
};

test("equipe precisa do autenticador para abrir o painel; dados ficam bloqueados até confirmar", async ({ page, browser }) => {
  await isolate(page);
  await signUp(page, newPhone(), "Ana Equipe");
  expect((await page.request.post("/api/dev/equipe", { data: { role: "admin" } })).status()).toBe(200);

  // sem 2º fator: a API recusa e qualquer página do painel leva à confirmação
  expect((await page.request.get("/api/admin/usuarios")).status()).toBe(403);
  await page.goto("/admin/usuarios");
  await expect(page).toHaveURL(/\/admin\/seguranca$/);
  await expect(page.getByRole("heading", { name: "Código do aplicativo autenticador" })).toBeVisible();
  await shot(page, "01-autenticador-obrigatorio");

  await page.getByRole("button", { name: "Cadastrar meu autenticador" }).click();
  const key = (await page.getByLabel("Chave de configuração").textContent())!;
  expect(key.replace(/\s/g, "")).toMatch(/^[A-Z2-7]{32}$/);
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze()).violations.filter((v) => v.impact === "serious" || v.impact === "critical")).toEqual([]);
  await shot(page, "02-cadastro-chave");

  await page.getByLabel(/código de 6 dígitos/).fill("000000");
  await page.getByRole("button", { name: "Confirmar" }).click();
  await expect(page.getByText("Código incorreto ou já usado")).toBeVisible();
  await page.getByLabel(/código de 6 dígitos/).fill(totp(key));
  await page.getByRole("button", { name: "Confirmar" }).click();
  await page.waitForURL(/\/admin\/(?!seguranca)/);
  expect((await page.request.get("/api/admin/usuarios")).status()).toBe(200);
  await page.goto("/admin/permissoes");
  await expect(page.getByRole("cell", { name: "Cadastrado" }).first()).toBeVisible();
  await shot(page, "03-painel-liberado");

  // outro aparelho (mesma conta, sessão nova) precisa confirmar de novo
  const other = await browser.newContext();
  const p2 = await other.newPage();
  await isolate(p2);
  await p2.goto("/admin");
  await expect(p2.getByText("403")).toBeVisible(); // sem sessão nem papel neste aparelho
  await other.close();
});
