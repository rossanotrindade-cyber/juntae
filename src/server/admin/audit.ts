/** Trilha de auditoria (append-only). Detalhes minimizados: sem telefone completo, código ou números de jogos. */
import type { Sql } from "../db/sql";

export interface AuditEntry { id: number; at: string; actor: string; action: string; entity: string; entityId: string; details?: Record<string, unknown> }
export type NewAudit = Omit<AuditEntry, "id" | "at">;

export interface AuditStore {
  record(e: NewAudit): Promise<void>;
  list(filter?: { entity?: string; action?: string }, limit?: number): Promise<AuditEntry[]>;
}

export class AuditLog implements AuditStore {
  private entries: AuditEntry[] = [];
  constructor(private clock: () => number = () => Date.now()) {}
  async record(e: NewAudit) {
    this.entries.push({ ...e, id: this.entries.length + 1, at: new Date(this.clock()).toISOString() });
  }
  async list(filter?: { entity?: string; action?: string }, limit = 100) {
    return this.entries.filter((e) => (!filter?.entity || e.entity === filter.entity) && (!filter?.action || e.action === filter.action)).slice(-limit).reverse();
  }
}

export class PgAuditLog implements AuditStore {
  constructor(private sql: Sql) {}
  async record(e: NewAudit) {
    await this.sql.query("insert into audit_log (actor, action, entity, entity_id, details) values ($1, $2, $3, $4, $5::jsonb)",
      [e.actor, e.action, e.entity, e.entityId, JSON.stringify(e.details ?? {})]);
  }
  async list(filter?: { entity?: string; action?: string }, limit = 100) {
    const rows = await this.sql.query<{ id: number | string; created_at: unknown; actor: string | null; action: string; entity: string; entity_id: string | null; details: unknown }>(
      `select id, created_at, actor, action, entity, entity_id, details from audit_log
       where ($1::text is null or entity = $1) and ($2::text is null or action = $2)
       order by id desc limit $3`, [filter?.entity ?? null, filter?.action ?? null, limit]);
    return rows.map((r) => ({
      id: Number(r.id), at: new Date(r.created_at instanceof Date ? r.created_at : String(r.created_at)).toISOString(),
      actor: r.actor ?? "—", action: r.action, entity: r.entity, entityId: r.entity_id ?? "-",
      details: (typeof r.details === "string" ? JSON.parse(r.details) : r.details) as Record<string, unknown>,
    }));
  }
}
