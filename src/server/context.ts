/** Instâncias do processo (dev, em memória). Em produção, adaptadores Supabase com a mesma interface. */
import { GameStore } from "./games/store";
import { ScanQuota } from "./scanner/quota";

const g = globalThis as unknown as { __juntaeGames?: GameStore; __juntaeQuota?: ScanQuota };
export const gameStore = () => (g.__juntaeGames ??= new GameStore());
export const scanQuota = () => (g.__juntaeQuota ??= new ScanQuota());
