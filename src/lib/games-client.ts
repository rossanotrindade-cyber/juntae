"use client";
import type { Game } from "@/domain/games";
import type { GameSource, LocalGame } from "@/domain/sync";
import { postJson } from "./api";
import { markLocalDeleted, putLocalGames } from "./local-games";

export function newGameId(): string {
  return `g${crypto.randomUUID().replace(/-/g, "")}`;
}

export type SaveOutcome =
  | { ok: true; cloud: boolean; count: number; limit: number | null }
  | { ok: false; status: number; message: string; errors?: string[] };

/** Registra no servidor (que aplica o limite do plano) e grava no aparelho. */
export async function saveGame(game: Game, source: GameSource): Promise<SaveOutcome> {
  let res: { status: number; data: { message?: string; errors?: string[]; cloud?: boolean; count?: number; limit?: number | null } };
  try {
    res = await postJson("/api/jogos", { game });
  } catch {
    return { ok: false, status: 0, message: "Sem conexão. O jogo não foi salvo; tente novamente." };
  }
  if (res.status !== 201) {
    return { ok: false, status: res.status, message: res.status === 401 ? "Entre para salvar seus jogos" : res.data.message ?? "Não foi possível salvar", errors: res.data.errors };
  }
  const now = new Date().toISOString();
  const local: LocalGame = { game, source, createdAt: now, updatedAt: now };
  await putLocalGames([local]);
  return { ok: true, cloud: !!res.data.cloud, count: res.data.count ?? 0, limit: res.data.limit ?? null };
}

export async function deleteGame(id: string): Promise<boolean> {
  const res = await fetch(`/api/jogos/${encodeURIComponent(id)}`, { method: "DELETE", credentials: "same-origin" });
  if (res.status !== 200 && res.status !== 204 && res.status !== 404) return false;
  await markLocalDeleted(id);
  return true;
}
