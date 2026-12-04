/**
 * Jogos guardados no aparelho, backup e sincronização.
 *  - Free: o jogo vive no aparelho (IndexedDB). Risco de perda ao limpar dados ou trocar de aparelho;
 *    a interface avisa e oferece backup em arquivo.
 *  - Plus: a nuvem guarda o backup; o aparelho mantém uma cópia para uso offline.
 * Regra de fusão: por id; vence a versão com updatedAt mais recente; exclusões (tombstones) são
 * respeitadas para que um jogo apagado não "ressuscite" a partir de uma cópia antiga.
 */
import { validateGame, type Game } from "./games";

export type GameSource = "manual" | "scanner" | "gerador" | "importado";

export interface LocalGame {
  game: Game;
  source: GameSource;
  createdAt: string;
  updatedAt: string;
  /** Presente quando o jogo foi excluído (tombstone para a sincronização). */
  deletedAt?: string;
}

export function mergeGames(a: LocalGame[], b: LocalGame[]): LocalGame[] {
  const byId = new Map<string, LocalGame>();
  const stamp = (g: LocalGame) => g.deletedAt && g.deletedAt > g.updatedAt ? g.deletedAt : g.updatedAt;
  for (const g of [...a, ...b]) {
    const prev = byId.get(g.game.id);
    if (!prev || stamp(g) > stamp(prev)) byId.set(g.game.id, g);
  }
  return [...byId.values()].sort((x, y) => y.createdAt.localeCompare(x.createdAt));
}

export const visibleGames = (list: LocalGame[]) => list.filter((g) => !g.deletedAt);

export const BACKUP_FORMAT = "juntae-backup";

export interface Backup { format: typeof BACKUP_FORMAT; version: 1; exportedAt: string; games: LocalGame[] }

export function makeBackup(games: LocalGame[], now = new Date()): Backup {
  return { format: BACKUP_FORMAT, version: 1, exportedAt: now.toISOString(), games: visibleGames(games) };
}

/** Lê um arquivo de backup sem confiar nele: valida formato e cada jogo; descarta o que for inválido. */
export function parseBackup(text: string): { ok: true; games: LocalGame[]; rejected: number } | { ok: false; error: string } {
  let data: unknown;
  try { data = JSON.parse(text); } catch { return { ok: false, error: "Arquivo não é um backup do Juntaê" }; }
  const d = data as Partial<Backup>;
  if (d?.format !== BACKUP_FORMAT || d.version !== 1 || !Array.isArray(d.games)) return { ok: false, error: "Arquivo não é um backup do Juntaê" };
  if (d.games.length > 1000) return { ok: false, error: "Backup grande demais (máximo de 1.000 jogos)" };
  const games: LocalGame[] = [];
  let rejected = 0;
  for (const g of d.games) {
    const ok = g && typeof g === "object" && g.game && typeof g.game.id === "string" && /^[A-Za-z0-9_-]{8,64}$/.test(g.game.id)
      && typeof g.createdAt === "string" && typeof g.updatedAt === "string" && safeValidate(g.game);
    if (ok) games.push({ game: g.game, source: "importado", createdAt: g.createdAt, updatedAt: g.updatedAt });
    else rejected++;
  }
  return { ok: true, games, rejected };
}

function safeValidate(game: Game): boolean {
  try { return validateGame(game).length === 0; } catch { return false; }
}
