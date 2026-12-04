/** Bolão do Dia administrado (módulo 5). Vitrine informativa: sem preço de cota e sem checkout. */
import { POOLS, type PoolFixture } from "@/fixtures/pools";
import { MODALITY_IDS, type ModalityId } from "@/domain/modalities";

export interface Pool extends Omit<PoolFixture, "demo"> { published: boolean; demo: boolean; updatedAt: string }
export type PoolInput = Pick<Pool, "modality" | "title" | "contestNumber" | "drawDate" | "availability" | "description">;

export function validatePool(p: Partial<PoolInput>): string[] {
  const e: string[] = [];
  if (!MODALITY_IDS.includes(p.modality as ModalityId)) e.push("Modalidade inválida");
  if (typeof p.title !== "string" || p.title.trim().length < 3 || p.title.length > 80) e.push("Título de 3 a 80 caracteres");
  if (!Number.isInteger(p.contestNumber) || p.contestNumber! < 1) e.push("Concurso inválido");
  if (typeof p.drawDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(p.drawDate)) e.push("Data no formato AAAA-MM-DD");
  if (!["disponivel", "ultimas", "esgotado"].includes(p.availability as string)) e.push("Disponibilidade inválida");
  if (typeof p.description !== "string" || p.description.length > 400) e.push("Descrição de até 400 caracteres");
  if (/R\$|\bpre[cç]o\b|\bcota[s]? por\b|\bganhe\b|garantid/i.test(`${p.title} ${p.description}`)) e.push("Sem preço de cota nem promessa de ganho no texto");
  return e;
}

export class PoolStore {
  private pools = new Map<string, Pool>();
  constructor(private clock: () => number = () => Date.now()) {
    for (const p of POOLS) this.pools.set(p.id, { ...p, published: true, demo: true, updatedAt: new Date(0).toISOString() });
  }
  list(all = false) { return [...this.pools.values()].filter((p) => all || p.published); }
  get(id: string, all = false) { const p = this.pools.get(id); return p && (all || p.published) ? p : undefined; }
  create(input: PoolInput): { ok: true; pool: Pool } | { ok: false; errors: string[] } {
    const errors = validatePool(input);
    if (errors.length) return { ok: false, errors };
    const id = `bolao-${Math.random().toString(36).slice(2, 10)}`;
    const pool: Pool = { ...input, id, published: false, demo: true, updatedAt: new Date(this.clock()).toISOString() };
    this.pools.set(id, pool);
    return { ok: true, pool };
  }
  update(id: string, patch: Partial<PoolInput>): { ok: true; pool: Pool } | { ok: false; errors: string[] } {
    const cur = this.pools.get(id);
    if (!cur) return { ok: false, errors: ["Bolão não encontrado"] };
    const next = { ...cur, ...patch };
    const errors = validatePool(next);
    if (errors.length) return { ok: false, errors };
    Object.assign(cur, patch, { updatedAt: new Date(this.clock()).toISOString() });
    return { ok: true, pool: cur };
  }
  setPublished(id: string, published: boolean) {
    const cur = this.pools.get(id);
    if (!cur) return false;
    cur.published = published; cur.updatedAt = new Date(this.clock()).toISOString();
    return true;
  }
}
