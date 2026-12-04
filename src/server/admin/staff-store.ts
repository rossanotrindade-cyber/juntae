/**
 * Diretório da equipe (papéis). Memória em desenvolvimento; tabela staff_members no banco.
 * staff_members.auth_id guarda o id do perfil (na autenticação própria, auth_id = id do perfil).
 */
import type { Sql } from "../db/sql";
import { can, type Permission, type StaffMember, type StaffRole } from "./staff";

export interface StaffStore {
  roleOf(userId: string): Promise<StaffRole | null>;
  list(): Promise<StaffMember[]>;
  grant(userId: string, role: StaffRole, by: string): Promise<StaffMember>;
  revoke(userId: string): Promise<boolean>;
  withPermission(perm: Permission): Promise<StaffMember[]>;
}

export class MemoryStaffStore implements StaffStore {
  private members = new Map<string, StaffMember>();
  constructor(private clock: () => number = () => Date.now()) {}
  async roleOf(userId: string) { const m = this.members.get(userId); return m?.active ? m.role : null; }
  async list() { return [...this.members.values()].map((m) => ({ ...m })); }
  async grant(userId: string, role: StaffRole, by: string) {
    const m: StaffMember = { userId, role, active: true, grantedAt: new Date(this.clock()).toISOString(), grantedBy: by };
    this.members.set(userId, m);
    return { ...m };
  }
  async revoke(userId: string) {
    const m = this.members.get(userId);
    if (!m || !m.active) return false;
    m.active = false;
    return true;
  }
  async withPermission(perm: Permission) { return (await this.list()).filter((m) => m.active && can(m.role, perm)); }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Row = { auth_id: string; role: StaffRole; active: boolean; created_at: unknown; granted_by: string | null };
const toMember = (r: Row): StaffMember => ({
  userId: r.auth_id, role: r.role, active: r.active,
  grantedAt: new Date(r.created_at instanceof Date ? r.created_at : String(r.created_at)).toISOString(), grantedBy: r.granted_by ?? "—",
});

export class PgStaffStore implements StaffStore {
  constructor(private sql: Sql) {}
  async roleOf(userId: string) {
    if (!UUID.test(userId)) return null;
    const [r] = await this.sql.query<{ role: StaffRole }>("select role from staff_members where auth_id = $1 and active", [userId]);
    return r?.role ?? null;
  }
  async list() { return (await this.sql.query<Row>("select auth_id, role, active, created_at, granted_by from staff_members order by created_at")).map(toMember); }
  async grant(userId: string, role: StaffRole, by: string) {
    const [r] = await this.sql.query<Row>(
      `insert into staff_members (auth_id, role, active, created_at, granted_by) values ($1, $2, true, now(), $3)
       on conflict (auth_id) do update set role = excluded.role, active = true, created_at = now(), granted_by = excluded.granted_by
       returning auth_id, role, active, created_at, granted_by`, [userId, role, by]);
    return toMember(r!);
  }
  async revoke(userId: string) {
    if (!UUID.test(userId)) return false;
    return (await this.sql.query("update staff_members set active = false where auth_id = $1 and active returning auth_id", [userId])).length > 0;
  }
  async withPermission(perm: Permission) { return (await this.list()).filter((m) => m.active && can(m.role, perm)); }
}
