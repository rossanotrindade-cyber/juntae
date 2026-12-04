/** Instâncias do processo (dev, em memória). Em produção, adaptadores Supabase com a mesma interface. */
import { GameStore } from "./games/store";
import { ScanQuota } from "./scanner/quota";
import { StaffDirectory } from "./admin/staff";
import { AuditLog } from "./admin/audit";
import { SettingsStore } from "./admin/settings";
import { PoolStore } from "./admin/pools";
import { ChatService } from "./chat/service";
import { SubscriptionService } from "./billing/subscriptions";
import { NotificationService } from "./push/notifications";
import { AnalyticsStore } from "./analytics/events";
import { authService } from "./auth/service";

type Ctx = {
  games?: GameStore; quota?: ScanQuota; staff?: StaffDirectory; audit?: AuditLog; settings?: SettingsStore;
  pools?: PoolStore; chat?: ChatService; subs?: SubscriptionService; push?: NotificationService; analytics?: AnalyticsStore;
};
const g = globalThis as unknown as { __juntae?: Ctx };
const ctx = (g.__juntae ??= {});

export const gameStore = () => (ctx.games ??= new GameStore());
export const scanQuota = () => (ctx.quota ??= new ScanQuota());
export const staffDirectory = () => (ctx.staff ??= new StaffDirectory());
export const auditLog = () => (ctx.audit ??= new AuditLog());
export const settingsStore = () => (ctx.settings ??= new SettingsStore());
export const poolStore = () => (ctx.pools ??= new PoolStore());
export const chatService = () => (ctx.chat ??= new ChatService());
export const notifications = () => (ctx.push ??= new NotificationService());
export const analytics = () => (ctx.analytics ??= new AnalyticsStore());
export const subscriptions = () => (ctx.subs ??= new SubscriptionService(undefined, (userId, plan) => {
  const before = authService().profiles.get(userId)?.plan;
  authService().setPlan(userId, plan);
  if (before !== plan) auditLog().record({ actor: "system:billing", action: "plan.changed", entity: "profile", entityId: userId, details: { plan } });
}));
