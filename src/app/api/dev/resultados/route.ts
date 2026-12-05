import type { NextRequest } from "next/server";
import { appEnv } from "@/server/auth/otp-adapter";
import { usingDatabase } from "@/server/context";
import { json, sameOrigin } from "@/server/http";
import { CAIXA_SLUG, type CaixaJson } from "@/server/results/caixa";
import { runResultsSync } from "@/server/results/run";
import SAMPLE from "@/server/results/amostra-caixa-2026-12-05.json";

/**
 * FERRAMENTA DE DESENVOLVIMENTO: carrega uma amostra real (capturada em 05/12/2026) da informação
 * pública da Caixa, sem acessar a internet, para testar as telas com resultados reais.
 * Inexistente em produção e com banco configurado (404).
 */
export async function POST(req: NextRequest) {
  if (appEnv() === "production" || usingDatabase()) return json({ error: "not_found" }, 404);
  if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);
  const r = await runResultsSync("dev:amostra", {
    backfillPerRun: 0,
    fetcher: async (m) => {
      const j = (SAMPLE as Record<string, CaixaJson>)[CAIXA_SLUG[m]];
      if (!j) throw new Error("HTTP 500");
      return j;
    },
  });
  return json(r);
}
