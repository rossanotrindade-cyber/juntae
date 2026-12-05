import type { NextRequest } from "next/server";
import { json } from "@/server/http";
import { safeEqual } from "@/server/auth/crypto";
import { resultsRepo } from "@/server/context";
import { runResultsSync } from "@/server/results/run";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MIN_INTERVAL_MS = 10 * 60_000;

/**
 * Busca agendada dos resultados públicos (Vercel Cron: 21h30, 22h30 e 23h30, depois dos sorteios, e 8h e 12h para o rateio que sai mais tarde; horário de Brasília). Com CRON_SECRET configurado,
 * só aceita a chamada com "Authorization: Bearer <CRON_SECRET>" (a Vercel envia sozinha). Sem ele,
 * aceita no máximo uma execução a cada 10 minutos, para ninguém usar o endereço para sobrecarregar a fonte.
 */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET?.trim();
  if (secret) {
    const given = req.headers.get("authorization") ?? "";
    if (!safeEqual(given, `Bearer ${secret}`)) return json({ error: "unauthorized" }, 401);
  } else {
    const [last] = await resultsRepo().lastRuns(1);
    if (last && Date.now() - Date.parse(last.startedAt) < MIN_INTERVAL_MS) return json({ error: "too_soon" }, 429);
  }
  const r = await runResultsSync("system:cron");
  return json(r.skipped ? { skipped: true } : { counts: r.counts, published: r.published, notified: r.notified, errors: r.errors.length, problems: r.errors.slice(0, 11).map((e) => `${e.modality}: ${e.message}`) });
}
