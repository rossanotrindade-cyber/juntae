import { describe, expect, it } from "vitest";
import { formatBRL, formatCivilDate, formatDateTimeBR, todayInSaoPaulo } from "@/domain/format";
import { PLAN_LIMITS, PLUS_PRICES, annualSavingsRatio } from "@/domain/plans";
import { MAIN_NAV, ADMIN_MODULES, isNavActive } from "@/domain/navigation";
import { FEATURE_FLAGS } from "@/domain/feature-flags";
import { frequencyTable, parityOf } from "@/domain/stats";
import { colors, contrastRatio } from "@/design/tokens";
import { detectPlatform } from "@/lib/install";
import type { Contest } from "@/fixtures/contests";

describe("formatação pt-BR / America/Sao_Paulo", () => {
  it("datas civis em dd/mm/aaaa sem deslocamento de fuso", () => {
    expect(formatCivilDate("2026-01-01")).toBe("01/01/2026");
    expect(() => formatCivilDate("01/01/2026")).toThrow();
  });
  it("BRL", () => {
    expect(formatBRL(19.9)).toBe("R$ 19,90");
    expect(formatBRL(1234567.5)).toBe("R$ 1.234.567,50");
  });
  it("instantes convertidos para horário de Brasília", () => {
    expect(formatDateTimeBR("2026-12-04T01:30:00Z")).toBe("03/12/2026, 22:30");
    expect(todayInSaoPaulo(new Date("2026-12-04T01:30:00Z"))).toBe("2026-12-03");
  });
});

describe("contrato de planos (§3)", () => {
  it("limites Free e Plus", () => {
    expect(PLAN_LIMITS.free).toEqual({ manualGames: 5, scansPerMonth: 3, statsWindowContests: 20 });
    expect(PLAN_LIMITS.plus.scansPerMonth).toBe(30);
    expect(PLAN_LIMITS.plus.manualGames).toBe(Infinity);
  });
  it("preços e economia do anual", () => {
    expect(PLUS_PRICES.monthly.amount).toBe(19.9);
    expect(PLUS_PRICES.annual.amount).toBe(119.9);
    expect(PLUS_PRICES.annual.monthlyEquivalent).toBeCloseTo(119.9 / 12, 1);
    expect(annualSavingsRatio()).toBeGreaterThan(0.49);
    expect(annualSavingsRatio()).toBeLessThan(0.51);
  });
});

describe("navegação", () => {
  it("5 itens na ordem aprovada", () => {
    expect(MAIN_NAV.map((n) => n.label)).toEqual(["Início", "Jogos", "Análises", "Bolão", "Perfil"]);
  });
  it("marca o item ativo por prefixo", () => {
    const [home, jogos, , bolao] = MAIN_NAV;
    expect(isNavActive(home!, "/")).toBe(true);
    expect(isNavActive(home!, "/jogos")).toBe(false);
    expect(isNavActive(home!, "/loterias/quina")).toBe(true);
    expect(isNavActive(jogos!, "/jogos/scanner")).toBe(true);
    expect(isNavActive(bolao!, "/chat/x")).toBe(true);
  });
  it("10 módulos de admin", () => expect(ADMIN_MODULES).toHaveLength(10));
});

describe("feature flags", () => {
  it("tudo que depende de autorização nasce desligado (resultados públicos da Caixa: decisão do proprietário)", () => {
    const { realResults, ...gated } = FEATURE_FLAGS;
    expect(realResults).toBe(true);
    expect(Object.values(gated).every((v) => v === false)).toBe(true);
  });
});

describe("estatística descritiva", () => {
  const c = (values: number[]) => ({ segments: [{ kind: "numbers", key: "d", values }] }) as unknown as Contest;
  it("frequência com denominador = concursos na janela e atraso", () => {
    const { rows, window } = frequencyTable([c([1, 2]), c([2, 3]), c([1, 3])], "d", 1, 4);
    expect(window).toBe(3);
    expect(rows.find((r) => r.value === 1)).toMatchObject({ count: 2, delay: 0 });
    expect(rows.find((r) => r.value === 3)).toMatchObject({ count: 2, delay: 1 });
    expect(rows.find((r) => r.value === 4)).toMatchObject({ count: 0, delay: null, share: 0 });
  });
  it("pares e ímpares", () => expect(parityOf([1, 2, 3, 4, 6])).toEqual({ even: 3, odd: 2 }));
});

describe("acessibilidade dos tokens (WCAG AA)", () => {
  for (const mode of ["light", "dark"] as const) {
    const t = colors[mode];
    it(`${mode}: texto sobre fundo e cartão ≥ 4.5`, () => {
      expect(contrastRatio(t.text, t.background)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(t.text, t.surface)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(t.textMuted, t.surface)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(t.primary, t.surface)).toBeGreaterThanOrEqual(4.5);
    });
  }
  it("amarelo só com texto escuro", () => {
    expect(contrastRatio("#FACC15", "#0F172A")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#FACC15", "#1346A0")).toBeGreaterThanOrEqual(3); // ícone/logotipo (elemento gráfico grande)
  });
});

describe("detecção de plataforma para instalação", () => {
  it.each([
    ["Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1", "ios-safari"],
    ["Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 CriOS/130.0 Mobile/15E148 Safari/604.1", "ios-other"],
    ["Mozilla/5.0 (Linux; Android 15; Pixel 7) AppleWebKit/537.36 Chrome/130.0 Mobile Safari/537.36", "android"],
    ["Mozilla/5.0 (Linux; Android 15; wv) AppleWebKit/537.36 Instagram 300.0", "in-app"],
    ["Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0", "desktop"],
  ])("%s → %s", (ua, expected) => expect(detectPlatform(ua)).toBe(expected));
});

describe("cores de modalidade", () => {
  it("monograma branco sobre a cor de destaque tem contraste AA", async () => {
    const { MODALITY_LIST } = await import("@/domain/modalities");
    for (const m of MODALITY_LIST) expect(contrastRatio(m.accent, "#FFFFFF"), m.id).toBeGreaterThanOrEqual(4.5);
  });
});
