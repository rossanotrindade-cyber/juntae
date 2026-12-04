/** Registro de jogos no Postgres. Mesmo contrato do GameStore em memória (store.ts). */
import { validateGame, type Game } from "@/domain/games";
import { PLAN_LIMITS, type PlanId } from "@/domain/plans";
import { BET_RULES } from "@/domain/bet-rules";
import type { Sql } from "../db/sql";
import type { GameRepo, SaveResult, StoredGame } from "./store";

type Row = { id: string; profile_id: string; modality: Game["modality"]; rules_version: string; game: unknown; created_at: unknown; updated_at: unknown };
const isoOf = (v: unknown) => new Date(v instanceof Date ? v : String(v)).toISOString();
const toStored = (r: Row): StoredGame => {
  const game = typeof r.game === "string" ? JSON.parse(r.game) : r.game;
  return { id: r.id, userId: r.profile_id, modality: r.modality, createdAt: isoOf(r.created_at), updatedAt: isoOf(r.updated_at), rulesVersion: r.rules_version, ...(game ? { game: game as Game } : {}) };
};

export class PgGameStore implements GameRepo {
  async forgetUser(userId: string) { if (UUID_RE.test(userId)) await this.sql.query("delete from game_records where profile_id = $1", [userId]); }
  constructor(private sql: Sql, private clock: () => number = () => Date.now()) {}

  async list(userId: string) {
    return (await this.sql.query<Row>("select * from game_records where profile_id = $1 order by created_at desc", [userId])).map(toStored);
  }
  async count(userId: string) {
    const [r] = await this.sql.query<{ n: number | string }>("select count(*)::int as n from game_records where profile_id = $1", [userId]);
    return Number(r?.n ?? 0);
  }

  async save(userId: string, plan: PlanId, game: Game): Promise<SaveResult> {
    const errors = validateGame(game);
    if (errors.length) return { ok: false, code: "invalid_game", errors };
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(game.id)) return { ok: false, code: "invalid_game", errors: ["Identificador inválido"] };
    const limit = PLAN_LIMITS[plan].manualGames;
    return this.sql.tx(async (q) => {
      await q.query("select id from profiles where id = $1 for update", [userId]); // serializa inclusões do mesmo usuário
      const [existing] = await q.query<Row>("select * from game_records where id = $1", [game.id]);
      if (existing && existing.profile_id !== userId) return { ok: false as const, code: "conflict" as const };
      const [c] = await q.query<{ n: number | string }>("select count(*)::int as n from game_records where profile_id = $1", [userId]);
      const count = Number(c?.n ?? 0);
      if (!existing && count >= limit) return { ok: false as const, code: "limit_reached" as const, count, limit };
      const now = new Date(this.clock()).toISOString();
      const [r] = await q.query<Row>(
        `insert into game_records (id, profile_id, modality, rules_version, game, created_at, updated_at) values ($1, $2, $3, $4, $5::jsonb, $6, $6)
         on conflict (id) do update set modality = excluded.modality, rules_version = excluded.rules_version, game = excluded.game, updated_at = excluded.updated_at
         returning *`,
        [game.id, userId, game.modality, BET_RULES[game.modality].rulesVersion, plan === "plus" ? JSON.stringify(game) : null, now]);
      return { ok: true as const, stored: toStored(r!), count: existing ? count : count + 1, limit };
    });
  }

  async remove(userId: string, id: string) {
    return (await this.sql.query("delete from game_records where id = $1 and profile_id = $2 returning id", [id, userId])).length > 0;
  }
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
