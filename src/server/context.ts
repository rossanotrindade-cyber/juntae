/**
 * Instâncias do processo. Com banco configurado (POSTGRES_URL), todos os serviços persistem no
 * Postgres/Supabase; sem banco (desenvolvimento e testes), ficam em memória com o mesmo contrato.
 */
import { db } from "./db/sql";
import { GameStore, type GameRepo } from "./games/store";
import { PgGameStore } from "./games/pg-store";
import { PgScanQuota, ScanQuota, type QuotaRepo } from "./scanner/quota";
import { MemoryStaffStore, PgStaffStore, type StaffStore } from "./admin/staff-store";
import { AuditLog, PgAuditLog, type AuditStore } from "./admin/audit";
import { PgSettingsStore, SettingsStore, type SettingsRepo } from "./admin/settings";
import { PgPoolStore, PoolStore, type PoolRepo } from "./admin/pools";
import { ChatService } from "./chat/service";
import { PgChatRepo } from "./chat/repo";
import { PgSubRepo, SubscriptionService } from "./billing/subscriptions";
import { NotificationService, PgNotificationService, type NotificationRepo } from "./push/notifications";
import { AnalyticsStore, PgAnalyticsStore, type AnalyticsRepo } from "./analytics/events";
import { authService } from "./auth/service";
import { MemoryResultsRepo, PgResultsRepo, type ResultsRepo } from "./results/repo";

type Ctx = {
  games?: GameRepo; quota?: QuotaRepo; staff?: StaffStore; audit?: AuditStore; settings?: SettingsRepo;
  pools?: PoolRepo; results?: ResultsRepo; chat?: ChatService; subs?: SubscriptionService; push?: NotificationRepo; analytics?: AnalyticsRepo;
};
const g = globalThis as unknown as { __juntae?: Ctx };
const ctx = (g.__juntae ??= {});

/** Escolhe a implementação: banco quando configurado, memória caso contrário. */
function pick<T>(mem: () => T, pg: (sql: NonNullable<ReturnType<typeof db>>) => T): T {
  const sql = db();
  return sql ? pg(sql) : mem();
}

export const usingDatabase = () => db() !== null;
export const gameStore = () => (ctx.games ??= pick<GameRepo>(() => new GameStore(), (s) => new PgGameStore(s)));
export const scanQuota = () => (ctx.quota ??= pick<QuotaRepo>(() => new ScanQuota(), (s) => new PgScanQuota(s)));
export const staffDirectory = () => (ctx.staff ??= pick<StaffStore>(() => new MemoryStaffStore(), (s) => new PgStaffStore(s)));
export const auditLog = () => (ctx.audit ??= pick<AuditStore>(() => new AuditLog(), (s) => new PgAuditLog(s)));
export const settingsStore = () => (ctx.settings ??= pick<SettingsRepo>(() => new SettingsStore(), (s) => new PgSettingsStore(s)));
export const poolStore = () => (ctx.pools ??= pick<PoolRepo>(() => new PoolStore(), (s) => new PgPoolStore(s)));
export const resultsRepo = () => (ctx.results ??= pick<ResultsRepo>(() => new MemoryResultsRepo(), (s) => new PgResultsRepo(s)));
export const chatService = () => (ctx.chat ??= pick(() => new ChatService(), (s) => new ChatService(undefined, new PgChatRepo(s))));
export const notifications = () => (ctx.push ??= pick<NotificationRepo>(() => new NotificationService(), (s) => new PgNotificationService(s)));
export const analytics = () => (ctx.analytics ??= pick<AnalyticsRepo>(() => new AnalyticsStore(), (s) => new PgAnalyticsStore(s)));
export const subscriptions = () => (ctx.subs ??= new SubscriptionService(undefined, async (userId, plan) => {
  const before = (await authService().getProfile(userId))?.plan;
  await authService().setPlan(userId, plan);
  if (before !== plan) await auditLog().record({ actor: "system:billing", action: "plan.changed", entity: "profile", entityId: userId, details: { plan } });
}, pick(() => undefined, (s) => new PgSubRepo(s))));

/** Só testes: descarta as instâncias para recriá-las (ex.: ao trocar de banco). */
export function resetContextForTests() { for (const k of Object.keys(ctx)) delete (ctx as Record<string, unknown>)[k]; delete (globalThis as { __juntaeAuth?: unknown }).__juntaeAuth; }
