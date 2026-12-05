/**
 * Leitura dos resultados para telas e APIs. Com resultados reais guardados (fonte pública da Caixa),
 * usa os reais; para uma modalidade ainda sem dados reais (ou com a ingestão desligada), mostra a
 * base fictícia de demonstração, sempre marcada como "Dados fictícios".
 */
import { MODALITY_IDS, type ModalityId } from "@/domain/modalities";
import { isEnabled } from "@/domain/feature-flags";
import { contestHistory, FIXTURE_FETCHED_AT, type Contest } from "@/fixtures/contests";
import { resultsRepo } from "../context";

export async function history(m: ModalityId, limit = 60): Promise<Contest[]> {
  if (isEnabled("realResults")) {
    try {
      const real = await resultsRepo().history(m, limit);
      if (real.length) return real;
    } catch { /* banco indisponível: segue com a base de demonstração */ }
  }
  return contestHistory(m).slice(0, limit);
}

export async function latest(m: ModalityId): Promise<Contest> {
  return (await history(m, 1))[0]!;
}

export async function allLatest(): Promise<Contest[]> {
  return Promise.all(MODALITY_IDS.map((m) => latest(m)));
}

export async function contest(m: ModalityId, n: number): Promise<Contest | undefined> {
  return (await history(m)).find((c) => c.number === n);
}

/** Próximos sorteios (calendário), ordenados por data. */
export async function upcoming(list?: Contest[]) {
  const all = list ?? (await allLatest());
  return all.filter((c) => c.nextDraw).map((c) => ({ modality: c.modality, demo: c.demo, ...c.nextDraw! }))
    .sort((a, b) => (a.date === b.date ? a.modality.localeCompare(b.modality) : a.date.localeCompare(b.date)));
}

/** Momento da leitura mais recente entre os concursos exibidos. */
export function fetchedAtOf(list: Contest[]): string {
  return list.reduce((acc, c) => (c.fetchedAt > acc ? c.fetchedAt : acc), list.some((c) => c.demo) ? FIXTURE_FETCHED_AT : "");
}

/** Há resultados reais guardados? (define os selos gerais de "dados fictícios") */
export async function hasRealResults(): Promise<boolean> {
  if (!isEnabled("realResults")) return false;
  try { return (await resultsRepo().history("mega-sena", 1)).length > 0; } catch { return false; }
}
