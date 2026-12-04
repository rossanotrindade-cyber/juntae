/** Bolão do Dia administrado (módulo 5). Vitrine informativa: sem preço de cota e sem checkout. */
import { POOLS, type PoolFixture } from "@/fixtures/pools";
import { MODALITY_IDS, type ModalityId } from "@/domain/modalities";
import type { Sql } from "../db/sql";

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

export type PoolResult = { ok: true; pool: Pool } | { ok: false; errors: string[] };
export interface PoolRepo {
  list(all?: boolean): Promise<Pool[]>;
  get(id: string, all?: boolean): Promise<Pool | undefined>;
  create(input: PoolInput): Promise<PoolResult>;
  update(id: string, patch: Partial<PoolInput>): Promise<PoolResult>;
  setPublished(id: string, published: boolean): Promise<boolean>;
}

const newPoolId = () => `bolao-${Math.random().toString(36).slice(2, 10)}`;
const pick = (p: Partial<PoolInput>): Partial<PoolInput> => {
  const out: Partial<PoolInput> = {};
  for (const k of ["modality", "title", "contestNumber", "drawDate", "availability", "description"] as const) if (p[k] !== undefined) (out as Record<string, unknown>)[k] = p[k];
  return out;
};

export class PoolStore implements PoolRepo {
  private pools = new Map<string, Pool>();
  constructor(private clock: () => number = () => Date.now()) {
    for (const p of POOLS) this.pools.set(p.id, { ...p, published: true, demo: true, updatedAt: new Date(0).toISOString() });
  }
  async list(all = false) { return [...this.pools.values()].filter((p) => all || p.published).map((p) => ({ ...p })); }
  async get(id: string, all = false) { const p = this.pools.get(id); return p && (all || p.published) ? { ...p } : undefined; }
  async create(input: PoolInput): Promise<PoolResult> {
    const errors = validatePool(input);
    if (errors.length) return { ok: false, errors };
    const pool: Pool = { ...(pick(input) as PoolInput), id: newPoolId(), published: false, demo: true, updatedAt: new Date(this.clock()).toISOString() };
    this.pools.set(pool.id, pool);
    return { ok: true, pool: { ...pool } };
  }
  async update(id: string, patch: Partial<PoolInput>): Promise<PoolResult> {
    const cur = this.pools.get(id);
    if (!cur) return { ok: false, errors: ["Bolão não encontrado"] };
    const errors = validatePool({ ...cur, ...pick(patch) });
    if (errors.length) return { ok: false, errors };
    Object.assign(cur, pick(patch), { updatedAt: new Date(this.clock()).toISOString() });
    return { ok: true, pool: { ...cur } };
  }
  async setPublished(id: string, published: boolean) {
    const cur = this.pools.get(id);
    if (!cur) return false;
    cur.published = published; cur.updatedAt = new Date(this.clock()).toISOString();
    return true;
  }
}

type PoolRow = { id: string; modality_id: ModalityId; title: string; contest_number: number; draw_date: unknown; availability: Pool["availability"]; description: string; published: boolean; demo: boolean; updated_at: unknown };
const dateOnly = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10));
const toPool = (r: PoolRow): Pool => ({
  id: r.id, modality: r.modality_id, title: r.title, contestNumber: r.contest_number, drawDate: dateOnly(r.draw_date),
  availability: r.availability, description: r.description, published: r.published, demo: r.demo,
  updatedAt: new Date(r.updated_at instanceof Date ? r.updated_at : String(r.updated_at)).toISOString(),
});

export class PgPoolStore implements PoolRepo {
  constructor(private sql: Sql, private clock: () => number = () => Date.now()) {}
  async list(all = false) {
    return (await this.sql.query<PoolRow>("select * from pools where $1 or published order by draw_date desc, id", [all])).map(toPool);
  }
  async get(id: string, all = false) {
    const [r] = await this.sql.query<PoolRow>("select * from pools where id = $1 and ($2 or published)", [id, all]);
    return r ? toPool(r) : undefined;
  }
  async create(input: PoolInput): Promise<PoolResult> {
    const errors = validatePool(input);
    if (errors.length) return { ok: false, errors };
    const [r] = await this.sql.query<PoolRow>(
      `insert into pools (id, modality_id, title, contest_number, draw_date, availability, description, published, demo, updated_at)
       values ($1, $2, $3, $4, $5, $6, $7, false, true, $8) returning *`,
      [newPoolId(), input.modality, input.title, input.contestNumber, input.drawDate, input.availability, input.description, new Date(this.clock()).toISOString()]);
    return { ok: true, pool: toPool(r!) };
  }
  async update(id: string, patch: Partial<PoolInput>): Promise<PoolResult> {
    const cur = await this.get(id, true);
    if (!cur) return { ok: false, errors: ["Bolão não encontrado"] };
    const next = { ...cur, ...pick(patch) };
    const errors = validatePool(next);
    if (errors.length) return { ok: false, errors };
    const [r] = await this.sql.query<PoolRow>(
      `update pools set modality_id = $2, title = $3, contest_number = $4, draw_date = $5, availability = $6, description = $7, updated_at = $8
       where id = $1 returning *`,
      [id, next.modality, next.title, next.contestNumber, next.drawDate, next.availability, next.description, new Date(this.clock()).toISOString()]);
    return { ok: true, pool: toPool(r!) };
  }
  async setPublished(id: string, published: boolean) {
    return (await this.sql.query("update pools set published = $2, updated_at = $3 where id = $1 returning id", [id, published, new Date(this.clock()).toISOString()])).length > 0;
  }
}
