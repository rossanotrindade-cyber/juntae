import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

/** Varre o código de UI em busca de termos proibidos pelo superprompt (§1, §13). */
function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = path.join(dir, f);
    return statSync(p).isDirectory() ? files(p) : /\.(tsx|ts)$/.test(p) ? [p] : [];
  });
}

const UI = [...files(path.resolve("src/app")), ...files(path.resolve("src/components"))];
const FORBIDDEN = [
  /\blucros?\b/i, /\bsaldos?\b/i, /\bcarteira\b/i, /\bgastos?\b/i,
  /ganhe (já|agora|dinheiro)/i, /garant(e|ia|ido)s? (de )?(ganho|prêmio|vitória)/i, /aumente suas chances/i,
  /comprar cota/i, /pagar cota/i,
];

describe("guardrails de conteúdo", () => {
  it("nenhuma tela fala de gastos, lucro, saldo, carteira, compra de cotas ou promessa de ganho", () => {
    const hits: string[] = [];
    for (const f of UI) {
      const src = readFileSync(f, "utf8");
      for (const re of FORBIDDEN) if (re.test(src)) hits.push(`${path.relative(process.cwd(), f)} ↔ ${re}`);
    }
    expect(hits).toEqual([]);
  });

  it("nenhum segredo/variável privilegiada referenciada no código cliente", () => {
    const clientFiles = UI.filter((f) => readFileSync(f, "utf8").includes('"use client"'));
    for (const f of clientFiles) {
      const src = readFileSync(f, "utf8");
      expect(src, f).not.toMatch(/SERVICE_ROLE|SECRET|API_KEY|process\.env\.(?!NODE_ENV)/);
    }
  });
});
