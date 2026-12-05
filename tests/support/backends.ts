/**
 * Backends para a suíte de contrato: os mesmos testes rodam em memória, no PGlite (Postgres
 * embutido) e, se TEST_POSTGRES_URL estiver definido, num Postgres real (concorrência de verdade).
 */
import { PGlite } from "@electric-sql/pglite";
import postgres from "postgres";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { wrapRowsClient, type Sql, type RowsClient } from "@/server/db/sql";
import { AuthService } from "@/server/auth/service";
import { MemoryAuthRepo, PgAuthRepo } from "@/server/auth/repo";
import { MockOtpDelivery } from "@/server/auth/otp-adapter";
import { GameStore, type GameRepo } from "@/server/games/store";
import { PgGameStore } from "@/server/games/pg-store";
import { PgScanQuota, ScanQuota, type QuotaRepo } from "@/server/scanner/quota";
import { MemoryStaffStore, PgStaffStore, type StaffStore } from "@/server/admin/staff-store";
import { AuditLog, PgAuditLog, type AuditStore } from "@/server/admin/audit";
import { PgSettingsStore, SettingsStore, type SettingsRepo } from "@/server/admin/settings";
import { PgPoolStore, PoolStore, type PoolRepo } from "@/server/admin/pools";
import { ChatService } from "@/server/chat/service";
import { MemoryChatRepo, PgChatRepo } from "@/server/chat/repo";
import { MemorySubRepo, PgSubRepo, SubscriptionService } from "@/server/billing/subscriptions";
import { NotificationService, PgNotificationService, type NotificationRepo } from "@/server/push/notifications";
import { MemoryResultsRepo, PgResultsRepo, type ResultsRepo } from "@/server/results/repo";
import { AnalyticsStore, PgAnalyticsStore, type AnalyticsRepo } from "@/server/analytics/events";

export interface Services {
  clock: { now: number; tick(ms: number): void };
  delivery: MockOtpDelivery;
  auth: AuthService;
  games: GameRepo;
  quota: QuotaRepo;
  staff: StaffStore;
  audit: AuditStore;
  settings: SettingsRepo;
  pools: PoolRepo;
  chat: ChatService;
  subs: SubscriptionService;
  plans: Record<string, string>;
  push: NotificationRepo;
  results: ResultsRepo;
  analytics: AnalyticsRepo;
  sql: Sql | null;
}

export interface Backend { name: string; setup(): Promise<void>; fresh(start?: number): Promise<Services>; teardown(): Promise<void> }

const migrations = () => {
  const dir = path.resolve("supabase/migrations");
  return readdirSync(dir).filter((f) => f.endsWith(".sql")).sort().map((f) => readFileSync(path.join(dir, f), "utf8"));
};
const SHIM = () => readFileSync(path.resolve("supabase/tests/supabase-shim.sql"), "utf8");

function build(sql: Sql | null, start: number): Services {
  const clock = { now: start, tick(ms: number) { this.now += ms; } };
  const c = () => clock.now;
  const delivery = new MockOtpDelivery();
  const auth = new AuthService(delivery, c, sql ? new PgAuthRepo(sql) : new MemoryAuthRepo());
  const plans: Record<string, string> = {};
  const subs = new SubscriptionService(c, async (u, p) => { plans[u] = p; await auth.setPlan(u, p); }, sql ? new PgSubRepo(sql) : new MemorySubRepo());
  return {
    clock, delivery, auth, plans, subs, sql,
    games: sql ? new PgGameStore(sql, c) : new GameStore(c),
    quota: sql ? new PgScanQuota(sql, c) : new ScanQuota(c),
    staff: sql ? new PgStaffStore(sql) : new MemoryStaffStore(c),
    audit: sql ? new PgAuditLog(sql) : new AuditLog(c),
    settings: sql ? new PgSettingsStore(sql) : new SettingsStore(),
    pools: sql ? new PgPoolStore(sql, c) : new PoolStore(c),
    chat: new ChatService(c, sql ? new PgChatRepo(sql) : new MemoryChatRepo()),
    push: sql ? new PgNotificationService(sql, c) : new NotificationService(c),
    results: sql ? new PgResultsRepo(sql) : new MemoryResultsRepo(),
    analytics: sql ? new PgAnalyticsStore(sql, c) : new AnalyticsStore(c),
  };
}

const RESET = `
  truncate profiles, auth_otps, auth_send_events, auth_signup_tickets, auth_counters, staff_members, audit_log,
    analytics_events, analytics_firsts, app_settings, webhook_events, contests, ingestion_runs restart identity cascade;
  delete from pools where id not like 'demo-%';
  update pools set published = true;
`;

const DEFAULT_START = Date.UTC(2026, 11, 4, 15); // sexta, 12h em Brasília

export const memoryBackend: Backend = {
  name: "memória",
  async setup() {},
  async fresh(start = DEFAULT_START) { return build(null, start); },
  async teardown() {},
};

export function pgliteBackend(): Backend {
  let pg: PGlite;
  return {
    name: "PGlite",
    async setup() {
      pg = new PGlite();
      await pg.exec(SHIM());
      for (const m of migrations()) await pg.exec(m);
    },
    async fresh(start = DEFAULT_START) {
      await pg.exec(RESET);
      return build(wrapRowsClient(pg as unknown as RowsClient), start);
    },
    async teardown() { await pg.close(); },
  };
}

/** Postgres real: cria um banco descartável, aplica shim e migrations. */
export function realPgBackend(url: string): Backend {
  const dbName = `juntae_contract_${process.pid}_${Date.now()}`;
  let admin: ReturnType<typeof postgres>;
  let client: ReturnType<typeof postgres>;
  const wrap = (c: ReturnType<typeof postgres> | postgres.TransactionSql): Sql => ({
    async query<T>(text: string, params: unknown[] = []) { return (await c.unsafe(text, params as never[])) as unknown as T[]; },
    async tx<T>(fn: (q: Sql) => Promise<T>) {
      if ("begin" in c) return (await (c as ReturnType<typeof postgres>).begin((t) => fn(wrap(t)))) as T;
      return fn(wrap(c));
    },
  });
  return {
    name: "Postgres real",
    async setup() {
      admin = postgres(url, { max: 1, onnotice: () => {} });
      await admin.unsafe(`create database ${dbName}`);
      const u = new URL(url); u.pathname = `/${dbName}`;
      client = postgres(u.toString(), { max: 10, prepare: false, onnotice: () => {} });
      await client.unsafe(SHIM()).simple();
      for (const m of migrations()) await client.unsafe(m).simple();
    },
    async fresh(start = DEFAULT_START) {
      await client.unsafe(RESET).simple();
      return build(wrap(client), start);
    },
    async teardown() {
      await client.end({ timeout: 2 });
      await admin.unsafe(`drop database if exists ${dbName} with (force)`);
      await admin.end({ timeout: 2 });
    },
  };
}

export function allBackends(): Backend[] {
  const list = [memoryBackend, pgliteBackend()];
  if (process.env.TEST_POSTGRES_URL) list.push(realPgBackend(process.env.TEST_POSTGRES_URL));
  return list;
}
