import { test, type Browser } from "@playwright/test";
import { isolate, signUp } from "./helpers";

/** Evidências da Fase D (EVIDENCE=1): admin, atendimento, assinatura simulada e notificações. */
test.skip(!process.env.EVIDENCE, "defina EVIDENCE=1 para gerar evidências");

async function person(browser: Browser, name: string, viewport: { width: number; height: number } | null, role?: string) {
  const ctx = await browser.newContext(viewport ? { viewport } : {});
  const page = await ctx.newPage();
  await isolate(page);
  await signUp(page, undefined, name);
  if (role) await page.request.post("/api/dev/equipe", { data: { role } });
  return { ctx, page };
}

test("evidências fase D", async ({ browser, page: _p }, info) => {
  test.setTimeout(120_000);
  const vp = info.project.use.viewport ?? null;
  const dir = `docs/evidencias/fase-d/${info.project.name}`;
  const client = await person(browser, "Cliente Demonstração", vp);
  const admin = await person(browser, "Admin Demonstração", vp, "admin");
  const shot = (p: typeof client.page, name: string) => p.screenshot({ path: `${dir}/${name}.jpg`, type: "jpeg", quality: 70, fullPage: true });

  await client.page.goto("/bolao/demo-ms-1");
  await client.page.getByRole("link", { name: "Falar com atendente" }).click();
  await client.page.getByLabel("Mensagem").fill("Olá, como funciona este bolão?");
  await client.page.getByRole("button", { name: "Enviar" }).click();
  await client.page.getByText("Olá, como funciona este bolão?").waitFor();
  await shot(client.page, "01-chat-cliente-aguardando");

  await admin.page.goto("/admin/atendimento");
  await admin.page.getByRole("link", { name: "Abrir" }).first().waitFor();
  await shot(admin.page, "02-admin-central-atendimento");
  await admin.page.getByRole("link", { name: "Abrir" }).first().click();
  await admin.page.getByRole("button", { name: "Assumir conversa" }).click();
  await admin.page.getByLabel("Mensagem").fill("Olá! Sou da equipe de atendimento. Posso explicar as condições.");
  await admin.page.getByRole("button", { name: "Enviar" }).click();
  await admin.page.getByText("Sou da equipe").waitFor();
  await shot(admin.page, "03-chat-equipe");
  await client.page.getByText("Sou da equipe").waitFor({ timeout: 10_000 });
  await shot(client.page, "04-chat-cliente-respondido");

  await client.page.goto("/planos");
  await client.page.getByRole("button", { name: "Assinar anual" }).click();
  await client.page.waitForURL(/checkout-simulado/);
  await shot(client.page, "05-checkout-simulado");
  await client.page.getByRole("button", { name: "Simular pagamento aprovado" }).click();
  await client.page.getByRole("status").waitFor();
  await client.page.goto("/assinatura/status");
  await client.page.getByTestId("sub-status").waitFor();
  await shot(client.page, "06-assinatura-ativa");

  await client.page.goto("/perfil");
  await client.page.getByLabel("Quero ser avisado quando um resultado for publicado").check();
  await client.page.locator("label.chip", { hasText: "Mega-Sena" }).getByRole("checkbox").check();
  await client.page.getByRole("button", { name: "Salvar preferências" }).click();
  await admin.page.request.post("/api/admin/resultados", { data: { action: "notificar", modality: "mega-sena" } });
  await client.page.reload();
  await client.page.getByRole("list", { name: "Avisos recebidos" }).waitFor();
  await shot(client.page, "07-perfil-notificacoes");

  for (const [i, slug] of ["dashboard", "assinaturas", "funil", "bolao", "resultados", "custos", "configuracoes", "permissoes"].entries()) {
    await admin.page.goto(`/admin/${slug}`);
    await admin.page.locator("main h2").first().waitFor();
    await shot(admin.page, `${String(i + 8).padStart(2, "0")}-admin-${slug}`);
  }
  await client.ctx.close(); await admin.ctx.close();
});
