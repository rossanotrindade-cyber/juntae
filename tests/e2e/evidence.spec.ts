import { test } from "@playwright/test";
import { skipOnboarding } from "./helpers";

/** Gera screenshots de evidência em docs/evidencias/fase-a quando EVIDENCE=1. */
test.skip(!process.env.EVIDENCE, "defina EVIDENCE=1 para gerar evidências");

const SHOTS = [
  { route: "/onboarding", name: "onboarding", onboarding: true },
  { route: "/", name: "home" },
  { route: "/loterias/mega-sena", name: "modalidade-mega-sena" },
  { route: "/loterias/loteca", name: "modalidade-loteca" },
  { route: "/analises", name: "analises" },
  { route: "/bolao", name: "bolao" },
  { route: "/perfil", name: "perfil" },
  { route: "/planos", name: "planos" },
  { route: "/instalar", name: "instalar" },
];

for (const s of SHOTS) {
  for (const theme of ["light", "dark"] as const) {
    test(`evidência ${s.name} ${theme}`, async ({ page }, info) => {
      if (theme === "dark" && !["home", "modalidade-mega-sena", "perfil"].includes(s.name)) test.skip();
      if (!s.onboarding) await skipOnboarding(page);
      await page.addInitScript(() => { try { localStorage.setItem("juntae:install-dismissed", "1"); } catch {} });
      await page.addInitScript((t) => { try { localStorage.setItem("juntae:theme", t); } catch {} }, theme);
      await page.goto(s.route);
      await page.waitForLoadState("networkidle");
      await page.screenshot({ path: `docs/evidencias/fase-a/${info.project.name}/${s.name}-${theme}.jpg`, type: "jpeg", quality: 70, fullPage: s.name !== "onboarding" });
    });
  }
}
