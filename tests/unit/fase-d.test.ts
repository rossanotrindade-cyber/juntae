/**
 * Regras puras da Fase D. As regras com estado (atendimento, assinatura, notificações, métricas,
 * bolões, equipe) estão em persistencia.test.ts e rodam em memória e no banco.
 */
import { describe, expect, it } from "vitest";
import { can, MODULE_PERMISSION, type StaffRole } from "@/server/admin/staff";
import { cleanText } from "@/server/chat/service";
import { sanitizeProps } from "@/server/analytics/events";
import { DEFAULT_HOURS, SettingsStore, supportAvailability } from "@/server/admin/settings";
import { validatePool } from "@/server/admin/pools";
import { costReport } from "@/server/admin/costs";

describe("permissões da equipe", () => {
  it("mínimo privilégio por papel", () => {
    const allowed = (r: StaffRole) => Object.keys(MODULE_PERMISSION).filter((m) => can(r, MODULE_PERMISSION[m]!));
    expect(allowed("admin")).toHaveLength(10);
    expect(allowed("attendant")).toEqual(["atendimento"]);
    expect(allowed("results_operator")).toEqual(["resultados"]);
    expect(allowed("supervisor")).toEqual(["dashboard", "usuarios", "funil", "bolao", "atendimento"]);
    expect(can(null, "dashboard.view")).toBe(false);
    expect(can("supervisor", "users.act")).toBe(false);
  });
});

describe("atendimento", () => {
  it("texto puro: remove caracteres de controle", () => {
    expect(cleanText("<b>oi</b>\u0007")).toBe("<b>oi</b>");
  });
  it("horário de atendimento em Brasília com previsão", () => {
    expect(supportAvailability(DEFAULT_HOURS, new Date("2026-12-04T15:00:00Z"))).toEqual({ open: true, next: null }); // sexta 12h
    expect(supportAvailability(DEFAULT_HOURS, new Date("2026-12-05T20:00:00Z"))).toEqual({ open: false, next: "segunda às 09:00" }); // sábado 17h
    expect(supportAvailability(DEFAULT_HOURS, new Date("2026-12-04T10:00:00Z"))).toEqual({ open: false, next: "hoje às 09:00" }); // sexta 7h
  });
});

describe("métricas, configurações, bolões e custos", () => {
  it("propriedades de métricas sem dados pessoais", () => {
    expect(sanitizeProps({ phone: "11999", numbers: "1,2", modality: "mega-sena", billing: "x y" })).toEqual({ modality: "mega-sena" });
  });
  it("flags de gate ficam travadas", () => {
    const f = new SettingsStore().flags();
    expect(f.filter((x) => x.locked).map((x) => x.key).sort()).toEqual(["bolaoCommercial", "phase2", "realCheckout", "realOcr", "realOtp", "realResults"]);
  });
  it("bolão: sem preço de cota nem promessa de ganho", () => {
    expect(validatePool({ modality: "mega-sena", title: "Bolão", contestNumber: 1, drawDate: "2026-12-05", availability: "disponivel", description: "Cota por R$ 10, ganhe já" })).toContain("Sem preço de cota nem promessa de ganho no texto");
  });
  it("custos com alerta de orçamento", () => {
    const lines = costReport({ ocr: 20_000, otp: 10, push: 0 });
    expect(lines[0]).toMatchObject({ total: 150, alert: true, demo: true });
    expect(lines[1]).toMatchObject({ total: 2.5, alert: false });
  });
});
