/**
 * Jogos do usuário, Teimosinha, estados de conferência e premiações (sem duplicidade).
 * Não há valores gastos, saldo ou lucro: apenas o histórico de premiações identificadas.
 */
import { checkEntry, validateEntry, type CheckResult, type GameEntry } from "./checking";
import type { ModalityId } from "./modalities";
import type { Contest } from "@/fixtures/contests";

export interface Game {
  id: string;
  modality: ModalityId;
  entry: GameEntry;
  /** Primeiro concurso e quantidade de concursos (Teimosinha quando > 1). */
  firstContest: number;
  contestsCount: number;
}

export type GameCheckStatus = "aguardando-sorteio" | "aguardando-rateio" | "premio-identificado" | "conferido-sem-premio";

export const STATUS_LABEL: Record<GameCheckStatus, string> = {
  "aguardando-sorteio": "Aguardando sorteio",
  "aguardando-rateio": "Aguardando rateio",
  "premio-identificado": "Prêmio identificado",
  "conferido-sem-premio": "Conferido sem prêmio",
};

export interface Award {
  /** Chave única: jogo + concurso + faixa (espelha a unique key da tabela awards). */
  key: string;
  gameId: string;
  modality: ModalityId;
  contest: number;
  tierId: string;
  label: string;
  combinations: number;
  /** Valor indicativo = combinações × valor por ganhador publicado. null enquanto não há rateio. */
  amount: number | null;
}

export interface GameContestCheck {
  gameId: string;
  contest: number;
  status: GameCheckStatus;
  result: CheckResult | null;
  awards: Award[];
}

export const MAX_TEIMOSINHA = 12; // limite técnico conservador até confirmação oficial

export function validateGame(game: Game): string[] {
  const errors = validateEntry(game.modality, game.entry);
  if (!Number.isInteger(game.firstContest) || game.firstContest < 1) errors.push("Concurso inicial inválido");
  if (!Number.isInteger(game.contestsCount) || game.contestsCount < 1 || game.contestsCount > MAX_TEIMOSINHA) {
    errors.push(`Teimosinha: de 1 a ${MAX_TEIMOSINHA} concursos`);
  }
  return errors;
}

/** Concursos distintos cobertos pelo jogo (Teimosinha vincula concursos consecutivos e distintos). */
export function contestsOf(game: Game): number[] {
  return Array.from({ length: game.contestsCount }, (_, i) => game.firstContest + i);
}

export function awardKey(gameId: string, contest: number, tierId: string) {
  return `${gameId}:${contest}:${tierId}`;
}

/** Confere um jogo contra um concurso (ou a ausência dele). Provisório nunca vira prêmio confirmado. */
export function checkGameContest(game: Game, contestNumber: number, contest: Contest | undefined): GameContestCheck {
  const base = { gameId: game.id, contest: contestNumber };
  if (!contest || contest.status === "provisional") return { ...base, status: "aguardando-sorteio", result: null, awards: [] };
  const result = checkEntry(game.modality, game.entry, contest.segments);
  if (result.wins.length === 0) return { ...base, status: "conferido-sem-premio", result, awards: [] };
  const awards: Award[] = result.wins.map((w) => {
    const tier = contest.prizes?.find((p) => p.tierId === w.tierId);
    return {
      key: awardKey(game.id, contestNumber, w.tierId),
      gameId: game.id, modality: game.modality, contest: contestNumber,
      tierId: w.tierId, label: w.label, combinations: w.combinations,
      amount: tier ? Math.round(tier.amountEach * w.combinations * 100) / 100 : null,
    };
  });
  const pendingPrizes = contest.status === "awaiting-prizes" || !contest.prizes;
  return { ...base, status: pendingPrizes ? "aguardando-rateio" : "premio-identificado", result, awards };
}

/** Confere todos os concursos de um jogo. `findContest` abstrai o repositório de resultados. */
export function checkGame(game: Game, findContest: (n: number) => Contest | undefined): GameContestCheck[] {
  return contestsOf(game).map((n) => checkGameContest(game, n, findContest(n)));
}

/** Status agregado: o "mais acionável" entre os concursos do jogo. */
export function aggregateStatus(checks: GameContestCheck[]): GameCheckStatus {
  const order: GameCheckStatus[] = ["premio-identificado", "aguardando-rateio", "aguardando-sorteio", "conferido-sem-premio"];
  return order.find((s) => checks.some((c) => c.status === s)) ?? "aguardando-sorteio";
}

/**
 * Livro de premiações idempotente. Reprocessar um concurso (ex.: após correção de resultado) substitui
 * as premiações daquele jogo+concurso; reprocessar sem mudanças não altera nada nem duplica.
 */
export class AwardLedger {
  private byKey = new Map<string, Award>();

  apply(check: GameContestCheck): { added: number; removed: number; updated: number } {
    const prefix = `${check.gameId}:${check.contest}:`;
    const incoming = new Map(check.awards.map((a) => [a.key, a]));
    let removed = 0, added = 0, updated = 0;
    for (const key of [...this.byKey.keys()]) {
      if (key.startsWith(prefix) && !incoming.has(key)) { this.byKey.delete(key); removed++; }
    }
    for (const [key, award] of incoming) {
      const prev = this.byKey.get(key);
      if (!prev) added++;
      else if (JSON.stringify(prev) !== JSON.stringify(award)) updated++;
      this.byKey.set(key, award);
    }
    return { added, removed, updated };
  }

  list(filter?: { modality?: ModalityId; contest?: number; gameId?: string }): Award[] {
    return [...this.byKey.values()].filter((a) =>
      (!filter?.modality || a.modality === filter.modality) &&
      (!filter?.contest || a.contest === filter.contest) &&
      (!filter?.gameId || a.gameId === filter.gameId));
  }

  /** Total de premiações identificadas com rateio publicado (histórico, não financeiro). */
  totalIdentified(filter?: Parameters<AwardLedger["list"]>[0]): number {
    return Math.round(this.list(filter).reduce((s, a) => s + (a.amount ?? 0), 0) * 100) / 100;
  }
}
