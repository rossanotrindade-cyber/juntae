import type { NextRequest } from "next/server";
import { PLAN_LIMITS } from "@/domain/plans";
import { gameStore, scanQuota, usingDatabase } from "@/server/context";
import { appEnv } from "@/server/auth/otp-adapter";
import { json } from "@/server/http";
import { requireUser } from "@/server/session";
import { periodOf } from "@/server/scanner/quota";

const lim = (n: number) => (Number.isFinite(n) ? n : null);

/** Uso do mês e limites efetivos calculados no servidor. */
export async function GET(req: NextRequest) {
  const u = await requireUser(req);
  if (!u.ok) return u.response;
  const plan = u.profile.plan;
  return u.finish(json({
    plan,
    period: periodOf(new Date()),
    scans: { used: await scanQuota().used(u.profile.id), limit: PLAN_LIMITS[plan].scansPerMonth },
    games: { count: await gameStore().count(u.profile.id), limit: lim(PLAN_LIMITS[plan].manualGames) },
    statsWindow: lim(PLAN_LIMITS[plan].statsWindowContests),
    devPlanToggle: appEnv() !== "production" && !usingDatabase(),
  }));
}
