/** Trilha de auditoria (append-only). Detalhes minimizados: sem telefone completo, código ou números de jogos. */
export interface AuditEntry { id: number; at: string; actor: string; action: string; entity: string; entityId: string; details?: Record<string, unknown> }

export class AuditLog {
  private entries: AuditEntry[] = [];
  constructor(private clock: () => number = () => Date.now()) {}
  record(e: Omit<AuditEntry, "id" | "at">): AuditEntry {
    const entry = { ...e, id: this.entries.length + 1, at: new Date(this.clock()).toISOString() };
    this.entries.push(entry);
    return entry;
  }
  list(filter?: { entity?: string; action?: string }, limit = 100): AuditEntry[] {
    return this.entries.filter((e) => (!filter?.entity || e.entity === filter.entity) && (!filter?.action || e.action === filter.action)).slice(-limit).reverse();
  }
}
