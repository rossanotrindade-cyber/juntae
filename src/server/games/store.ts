/**
 * Registro de jogos no servidor.
 *  - Free: o conteúdo do jogo fica no aparelho (IndexedDB). O servidor guarda só o REGISTRO (id,
 *    modalidade, data) para aplicar o limite de 5 jogos — sem números (minimização).
 *  - Plus: o servidor guarda o jogo completo como backup privado na nuvem.
 * Downgrade: nada é apagado; acima de 5, novas inclusões ficam bloqueadas até excluir.
 */
import { validateGame, type Game } from "@/domain/games";
import { PLAN_LIMITS, type PlanId } from "@/domain/plans";
import { BET_RULES } from "@/domain/bet-rules";

export interface StoredGame {
  id: string;
  userId: string;
  modality: Game["modality"];
  createdAt: string;
  updatedAt: string;
  rulesVersion: string;
  /** Presente apenas para Plus (backup na nuvem). */
  game?: Game;
}

export type SaveResult =
  | { ok: true; stored: StoredGame; count: number; limit: number }
  | { ok: false; code: "invalid_game" | "limit_reached" | "conflict"; errors?: string[]; count?: number; limit?: number };

export class GameStore {
  private games = new Map<string, StoredGame>(); // id → registro
  constructor(private clock: () => number = () => Date.now()) {}

  list(userId: string): StoredGame[] {
    return [...this.games.values()].filter((g) => g.userId === userId).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  count(userId: string) { return this.list(userId).length; }

  save(userId: string, plan: PlanId, game: Game): SaveResult {
    const errors = validateGame(game);
    if (errors.length) return { ok: false, code: "invalid_game", errors };
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(game.id)) return { ok: false, code: "invalid_game", errors: ["Identificador inválido"] };
    const existing = this.games.get(game.id);
    if (existing && existing.userId !== userId) return { ok: false, code: "conflict" };
    const limit = PLAN_LIMITS[plan].manualGames;
    const count = this.count(userId);
    if (!existing && count >= limit) return { ok: false, code: "limit_reached", count, limit };
    const now = new Date(this.clock()).toISOString();
    const stored: StoredGame = {
      id: game.id, userId, modality: game.modality, createdAt: existing?.createdAt ?? now, updatedAt: now,
      rulesVersion: BET_RULES[game.modality].rulesVersion,
      ...(plan === "plus" ? { game } : {}),
    };
    this.games.set(game.id, stored);
    return { ok: true, stored, count: existing ? count : count + 1, limit };
  }

  remove(userId: string, id: string): boolean {
    const g = this.games.get(id);
    if (!g || g.userId !== userId) return false;
    this.games.delete(id);
    return true;
  }

}
