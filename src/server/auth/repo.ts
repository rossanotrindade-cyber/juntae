/**
 * Armazenamento da autenticação. A lógica (service.ts) é uma só; o armazenamento tem duas versões:
 *  - MemoryAuthRepo: desenvolvimento e testes, sem banco;
 *  - PgAuthRepo: Postgres/Supabase (tabelas auth_* da migration da Fase E).
 * Operações que precisam ser atômicas entre instâncias (tentativas do código, uso único de ticket,
 * rotação de sessão) são feitas numa única instrução SQL condicional.
 */
import type { Sql } from "../db/sql";
import type { Profile } from "./service";

export interface OtpRecord { codeHash: string; expiresAt: number; attempts: number; sentAt: number }
export interface SessionRecord {
  id: string; userId: string; familyId: string; tokenHash: string;
  createdAt: number; familyCreatedAt: number; lastUsedAt: number;
  rotatedAt?: number; revokedAt?: number; userAgent?: string;
}
export type NewProfile = Omit<Profile, "id" | "plan">;
export type NewSession = Omit<SessionRecord, "id" | "familyId" | "rotatedAt" | "revokedAt"> & { familyId?: string };

export interface AuthRepo {
  getOtp(phone: string): Promise<OtpRecord | null>;
  putOtp(phone: string, rec: OtpRecord): Promise<void>;
  deleteOtp(phone: string): Promise<void>;
  /** Incrementa tentativas e devolve o registro já incrementado (null se não existe). */
  bumpOtpAttempts(phone: string): Promise<OtpRecord | null>;
  /** Apaga o código só se ainda for o mesmo hash (uso único entre instâncias). */
  consumeOtp(phone: string, codeHash: string): Promise<boolean>;

  countSends(key: string, sinceMs: number): Promise<number>;
  addSend(key: string, atMs: number): Promise<void>;

  putTicket(hash: string, phone: string, expiresAt: number): Promise<void>;
  /** Remove e devolve o ticket (uso único). */
  takeTicket(hash: string): Promise<{ phone: string; expiresAt: number } | null>;

  profileById(id: string): Promise<Profile | null>;
  profileIdByPhone(phone: string): Promise<string | null>;
  /** Cria o perfil; null se o telefone já tem cadastro. */
  insertProfile(p: NewProfile): Promise<Profile | null>;
  listProfiles(): Promise<Profile[]>;
  setPlan(userId: string, plan: Profile["plan"], atMs: number): Promise<void>;

  insertSession(s: NewSession): Promise<SessionRecord>;
  sessionByHash(tokenHash: string): Promise<SessionRecord | null>;
  touchSession(id: string, atMs: number): Promise<void>;
  revokeSession(id: string, atMs: number): Promise<void>;
  /** Marca como rotacionada se ainda não estava; false se outra requisição já rotacionou. */
  markRotated(id: string, atMs: number): Promise<boolean>;
  revokeFamily(familyId: string, atMs: number): Promise<void>;
  revokeUser(userId: string, atMs: number): Promise<void>;
  countActiveSessions(userId: string): Promise<number>;

  increment(counter: string): Promise<void>;
  counter(counter: string): Promise<number>;
}

/* ------------------------------------------------------------------ memória --- */

export class MemoryAuthRepo implements AuthRepo {
  private profiles = new Map<string, Profile>();
  private byPhone = new Map<string, string>();
  private otps = new Map<string, OtpRecord>();
  private sends = new Map<string, number[]>();
  private tickets = new Map<string, { phone: string; expiresAt: number }>();
  private sessions = new Map<string, SessionRecord>(); // por tokenHash
  private counters = new Map<string, number>();
  private seq = 0;
  private rnd = () => Math.random().toString(36).slice(2, 8);

  async getOtp(phone: string) { const r = this.otps.get(phone); return r ? { ...r } : null; }
  async putOtp(phone: string, rec: OtpRecord) { this.otps.set(phone, { ...rec }); }
  async deleteOtp(phone: string) { this.otps.delete(phone); }
  async bumpOtpAttempts(phone: string) { const r = this.otps.get(phone); if (!r) return null; r.attempts++; return { ...r }; }
  async consumeOtp(phone: string, codeHash: string) {
    const r = this.otps.get(phone);
    if (!r || r.codeHash !== codeHash) return false;
    this.otps.delete(phone);
    return true;
  }

  async countSends(key: string, sinceMs: number) {
    const recent = (this.sends.get(key) ?? []).filter((t) => t > sinceMs);
    this.sends.set(key, recent);
    return recent.length;
  }
  async addSend(key: string, atMs: number) { this.sends.set(key, [...(this.sends.get(key) ?? []), atMs]); }

  async putTicket(hash: string, phone: string, expiresAt: number) { this.tickets.set(hash, { phone, expiresAt }); }
  async takeTicket(hash: string) { const t = this.tickets.get(hash) ?? null; this.tickets.delete(hash); return t; }

  async profileById(id: string) { const p = this.profiles.get(id); return p ? structuredClone(p) : null; }
  async profileIdByPhone(phone: string) { return this.byPhone.get(phone) ?? null; }
  async insertProfile(p: NewProfile) {
    if (this.byPhone.has(p.phoneE164)) return null;
    const profile: Profile = { ...p, id: `u_${++this.seq}_${this.rnd()}`, plan: "free" };
    this.profiles.set(profile.id, profile);
    this.byPhone.set(p.phoneE164, profile.id);
    return structuredClone(profile);
  }
  async listProfiles() { return [...this.profiles.values()].map((p) => structuredClone(p)); }
  async setPlan(userId: string, plan: Profile["plan"]) { const p = this.profiles.get(userId); if (p) p.plan = plan; }

  async insertSession(s: NewSession) {
    const rec: SessionRecord = { ...s, id: `s_${++this.seq}`, familyId: s.familyId ?? `f_${this.seq}_${this.rnd()}` };
    this.sessions.set(rec.tokenHash, rec);
    return { ...rec };
  }
  async sessionByHash(tokenHash: string) { const r = this.sessions.get(tokenHash); return r ? { ...r } : null; }
  private byId(id: string) { for (const s of this.sessions.values()) if (s.id === id) return s; return undefined; }
  async touchSession(id: string, atMs: number) { const s = this.byId(id); if (s) s.lastUsedAt = atMs; }
  async revokeSession(id: string, atMs: number) { const s = this.byId(id); if (s && !s.revokedAt) s.revokedAt = atMs; }
  async markRotated(id: string, atMs: number) { const s = this.byId(id); if (!s || s.rotatedAt) return false; s.rotatedAt = atMs; return true; }
  async revokeFamily(familyId: string, atMs: number) { for (const s of this.sessions.values()) if (s.familyId === familyId && !s.revokedAt) s.revokedAt = atMs; }
  async revokeUser(userId: string, atMs: number) { for (const s of this.sessions.values()) if (s.userId === userId && !s.revokedAt) s.revokedAt = atMs; }
  async countActiveSessions(userId: string) { return [...this.sessions.values()].filter((s) => s.userId === userId && !s.revokedAt && !s.rotatedAt).length; }

  async increment(counter: string) { this.counters.set(counter, (this.counters.get(counter) ?? 0) + 1); }
  async counter(counter: string) { return this.counters.get(counter) ?? 0; }

  /** Só para testes: conteúdo bruto guardado (verifica que nada sensível fica em claro). */
  dumpForTests() { return JSON.stringify({ otps: [...this.otps.values()], tickets: [...this.tickets.keys()], sessions: [...this.sessions.values()] }); }
}

/* ----------------------------------------------------------------- Postgres --- */

const iso = (ms: number) => new Date(ms).toISOString();
const ms = (v: unknown): number => (v instanceof Date ? v.getTime() : new Date(String(v)).getTime());
const msOpt = (v: unknown): number | undefined => (v == null ? undefined : ms(v));

type ProfileRow = {
  id: string; name: string; phone_e164: string; phone_verified_at: unknown; adult_declared_at: unknown;
  terms_version: string; privacy_version: string; marketing_opt_in: boolean; marketing_consent_at: unknown;
  plan: Profile["plan"]; created_at: unknown;
};
const PROFILE_COLS = "id, name, phone_e164, phone_verified_at, adult_declared_at, terms_version, privacy_version, marketing_opt_in, marketing_consent_at, plan, created_at";
const toProfile = (r: ProfileRow): Profile => ({
  id: r.id, name: r.name, phoneE164: r.phone_e164,
  phoneVerifiedAt: new Date(ms(r.phone_verified_at)).toISOString(),
  adultDeclaredAt: new Date(ms(r.adult_declared_at)).toISOString(),
  termsVersion: r.terms_version, privacyVersion: r.privacy_version,
  marketingConsent: { granted: r.marketing_opt_in, at: new Date(ms(r.marketing_consent_at ?? r.created_at)).toISOString() },
  plan: r.plan, createdAt: new Date(ms(r.created_at)).toISOString(),
});

type SessionRow = {
  id: string; profile_id: string; family_id: string; token_hash: string; created_at: unknown; family_created_at: unknown;
  last_used_at: unknown; rotated_at: unknown; revoked_at: unknown; user_agent: string | null;
};
const toSession = (r: SessionRow): SessionRecord => ({
  id: r.id, userId: r.profile_id, familyId: r.family_id, tokenHash: r.token_hash,
  createdAt: ms(r.created_at), familyCreatedAt: ms(r.family_created_at), lastUsedAt: ms(r.last_used_at),
  rotatedAt: msOpt(r.rotated_at), revokedAt: msOpt(r.revoked_at), userAgent: r.user_agent ?? undefined,
});
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class PgAuthRepo implements AuthRepo {
  constructor(private sql: Sql) {}

  async getOtp(phone: string) {
    const [r] = await this.sql.query<{ code_hash: string; expires_at: unknown; attempts: number; sent_at: unknown }>(
      "select code_hash, expires_at, attempts, sent_at from auth_otps where phone_e164 = $1", [phone]);
    return r ? { codeHash: r.code_hash, expiresAt: ms(r.expires_at), attempts: r.attempts, sentAt: ms(r.sent_at) } : null;
  }
  async putOtp(phone: string, rec: OtpRecord) {
    await this.sql.query(
      `insert into auth_otps (phone_e164, code_hash, expires_at, attempts, sent_at) values ($1, $2, $3, $4, $5)
       on conflict (phone_e164) do update set code_hash = excluded.code_hash, expires_at = excluded.expires_at, attempts = excluded.attempts, sent_at = excluded.sent_at`,
      [phone, rec.codeHash, iso(rec.expiresAt), rec.attempts, iso(rec.sentAt)]);
  }
  async deleteOtp(phone: string) { await this.sql.query("delete from auth_otps where phone_e164 = $1", [phone]); }
  async bumpOtpAttempts(phone: string) {
    const [r] = await this.sql.query<{ code_hash: string; expires_at: unknown; attempts: number; sent_at: unknown }>(
      "update auth_otps set attempts = attempts + 1 where phone_e164 = $1 returning code_hash, expires_at, attempts, sent_at", [phone]);
    return r ? { codeHash: r.code_hash, expiresAt: ms(r.expires_at), attempts: r.attempts, sentAt: ms(r.sent_at) } : null;
  }
  async consumeOtp(phone: string, codeHash: string) {
    const rows = await this.sql.query("delete from auth_otps where phone_e164 = $1 and code_hash = $2 returning phone_e164", [phone, codeHash]);
    return rows.length > 0;
  }

  async countSends(key: string, sinceMs: number) {
    const [r] = await this.sql.query<{ n: number | string }>("select count(*)::int as n from auth_send_events where key = $1 and at > $2", [key, iso(sinceMs)]);
    return Number(r?.n ?? 0);
  }
  async addSend(key: string, atMs: number) {
    await this.sql.query("insert into auth_send_events (key, at) values ($1, $2)", [key, iso(atMs)]);
    // limpeza oportunista: eventos com mais de 1 dia não servem para o rate limit
    await this.sql.query("delete from auth_send_events where key = $1 and at < $2", [key, iso(atMs - 86_400_000)]);
  }

  async putTicket(hash: string, phone: string, expiresAt: number) {
    await this.sql.query("insert into auth_signup_tickets (ticket_hash, phone_e164, expires_at) values ($1, $2, $3)", [hash, phone, iso(expiresAt)]);
  }
  async takeTicket(hash: string) {
    const [r] = await this.sql.query<{ phone_e164: string; expires_at: unknown }>(
      "delete from auth_signup_tickets where ticket_hash = $1 returning phone_e164, expires_at", [hash]);
    return r ? { phone: r.phone_e164, expiresAt: ms(r.expires_at) } : null;
  }

  async profileById(id: string) {
    if (!UUID.test(id)) return null;
    const [r] = await this.sql.query<ProfileRow>(`select ${PROFILE_COLS} from profiles where id = $1`, [id]);
    return r ? toProfile(r) : null;
  }
  async profileIdByPhone(phone: string) {
    const [r] = await this.sql.query<{ id: string }>("select id from profiles where phone_e164 = $1", [phone]);
    return r?.id ?? null;
  }
  async insertProfile(p: NewProfile) {
    return this.sql.tx(async (q) => {
      const [r] = await q.query<ProfileRow>(
        `insert into profiles (id, auth_id, name, phone_e164, phone_verified_at, adult_declared_at, terms_version, privacy_version, marketing_opt_in, marketing_consent_at, created_at)
         select g.id, g.id, $1, $2, $3, $4, $5, $6, $7, $8, $9 from (select gen_random_uuid() as id) g
         on conflict (phone_e164) do nothing
         returning ${PROFILE_COLS}`,
        [p.name, p.phoneE164, p.phoneVerifiedAt, p.adultDeclaredAt, p.termsVersion, p.privacyVersion, p.marketingConsent.granted, p.marketingConsent.at, p.createdAt]);
      if (!r) return null;
      // prova de consentimento versionado (LGPD)
      await q.query(
        `insert into consent_events (profile_id, kind, version, granted, created_at) values
         ($1, 'adult', null, true, $5), ($1, 'terms', $2, true, $5), ($1, 'privacy', $3, true, $5), ($1, 'marketing', null, $4, $5)`,
        [r.id, p.termsVersion, p.privacyVersion, p.marketingConsent.granted, p.createdAt]);
      return toProfile(r);
    });
  }
  async listProfiles() {
    return (await this.sql.query<ProfileRow>(`select ${PROFILE_COLS} from profiles order by created_at desc limit 1000`)).map(toProfile);
  }
  async setPlan(userId: string, plan: Profile["plan"], atMs: number) {
    if (!UUID.test(userId)) return;
    await this.sql.query("update profiles set plan = $2, plan_changed_at = $3 where id = $1 and plan is distinct from $2", [userId, plan, iso(atMs)]);
  }

  async insertSession(s: NewSession) {
    const [r] = await this.sql.query<SessionRow>(
      `insert into auth_sessions (profile_id, family_id, token_hash, created_at, family_created_at, last_used_at, user_agent)
       values ($1, coalesce($2::uuid, gen_random_uuid()), $3, $4, $5, $6, $7) returning *`,
      [s.userId, s.familyId ?? null, s.tokenHash, iso(s.createdAt), iso(s.familyCreatedAt), iso(s.lastUsedAt), s.userAgent?.slice(0, 300) ?? null]);
    return toSession(r!);
  }
  async sessionByHash(tokenHash: string) {
    const [r] = await this.sql.query<SessionRow>("select * from auth_sessions where token_hash = $1", [tokenHash]);
    return r ? toSession(r) : null;
  }
  async touchSession(id: string, atMs: number) { await this.sql.query("update auth_sessions set last_used_at = $2 where id = $1", [id, iso(atMs)]); }
  async revokeSession(id: string, atMs: number) { await this.sql.query("update auth_sessions set revoked_at = $2 where id = $1 and revoked_at is null", [id, iso(atMs)]); }
  async markRotated(id: string, atMs: number) {
    const rows = await this.sql.query("update auth_sessions set rotated_at = $2 where id = $1 and rotated_at is null returning id", [id, iso(atMs)]);
    return rows.length > 0;
  }
  async revokeFamily(familyId: string, atMs: number) {
    await this.sql.query("update auth_sessions set revoked_at = $2 where family_id = $1 and revoked_at is null", [familyId, iso(atMs)]);
  }
  async revokeUser(userId: string, atMs: number) {
    if (!UUID.test(userId)) return;
    await this.sql.query("update auth_sessions set revoked_at = $2 where profile_id = $1 and revoked_at is null", [userId, iso(atMs)]);
  }
  async countActiveSessions(userId: string) {
    if (!UUID.test(userId)) return 0;
    const [r] = await this.sql.query<{ n: number | string }>(
      "select count(*)::int as n from auth_sessions where profile_id = $1 and revoked_at is null and rotated_at is null", [userId]);
    return Number(r?.n ?? 0);
  }

  async increment(counter: string) {
    await this.sql.query("insert into auth_counters (name, value) values ($1, 1) on conflict (name) do update set value = auth_counters.value + 1", [counter]);
  }
  async counter(counter: string) {
    const [r] = await this.sql.query<{ value: number | string }>("select value from auth_counters where name = $1", [counter]);
    return Number(r?.value ?? 0);
  }
}
