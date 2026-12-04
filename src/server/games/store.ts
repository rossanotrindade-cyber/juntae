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

export interface GameRepo {
  /** Exclusão de conta (LGPD): apaga os dados do usuário. No banco, a cascata do perfil já remove; aqui fica explícito. */
  forgetUser(userId: string): Promise<void>;
  list(userId: string): Promise<StoredGame[]>;
  count(userId: string): Promise<number>;
  save(userId: string, plan: PlanId, game: Game): Promise<SaveResult>;
  remove(userId: string, id: string): Promise<boolean>;
}

export class GameStore implements GameRepo {
  async forgetUser(userId: string) { for (const [k, g] of this.games) if (g.userId === userId) this.games.delete(k); }
  private games = new Map<string, StoredGame>(); // id → registro
  constructor(private clock: () => number = () => Date.now()) {}

  async list(userId: string): Promise<StoredGame[]> { return this.listSync(userId); }
  /** Síncrono: sem await entre ler e gravar, o limite é atômico no processo. */
  private listSync(userId: string): StoredGame[] {
    return [...this.games.values()].filter((g) => g.userId === userId).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async count(userId: string) { return (await this.list(userId)).length; }

  async save(userId: string, plan: PlanId, game: Game): Promise<SaveResult> {
    const errors = validateGame(game);
    if (errors.length) return { ok: false, code: "invalid_game", errors };
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(game.id)) return { ok: false, code: "invalid_game", errors: ["Identificador inválido"] };
    const existing = this.games.get(game.id);
    if (existing && existing.userId !== userId) return { ok: false, code: "conflict" };
    const limit = PLAN_LIMITS[plan].manualGames;
    const count = this.listSync(userId).length;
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

  async remove(userId: string, id: string): Promise<boolean> {
    const g = this.games.get(id);
    if (!g || g.userId !== userId) return false;
    this.games.delete(id);
    return true;
  }

}
