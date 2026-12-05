/**
 * Fonte alternativa dos resultados: a loteriascaixa-api, API pública e gratuita (sem chave) que republica
 * os resultados oficiais da Caixa. Decisão do proprietário (05/12/2026): a Caixa recusa (HTTP 403, firewall)
 * chamadas de servidores de nuvem, e o app não se disfarça de navegador para passar pelo bloqueio.
 *
 * O JSON é convertido para o formato da Caixa e passa pela mesma conversão e validação (parseCaixa +
 * normalize): o que não bater é rejeitado. A Loteca não existe nesta fonte; para ela tentamos a Caixa.
 */
import { withRetry } from "@/domain/ingestion";
import type { ModalityId } from "@/domain/modalities";
import { CAIXA_SLUG, fetchCaixaOnce, type CaixaFetcher, type CaixaJson } from "./caixa";

export const ESPELHO_BASE = "https://loteriascaixa-api.herokuapp.com/api";
export const ESPELHO_NOME = "loteriascaixa-api";

/** Campos usados do JSON da loteriascaixa-api. */
export interface EspelhoJson {
  concurso?: number;
  data?: string;
  dezenas?: string[] | null;
  trevos?: string[] | null;
  timeCoracao?: string | null;
  mesSorte?: string | null;
  premiacoes?: { faixa: number; ganhadores: number; valorPremio: number }[] | null;
  proximoConcurso?: number;
  dataProximoConcurso?: string;
  valorEstimadoProximoConcurso?: number;
}

/** Modalidades que a fonte alternativa não oferece. */
export const FORA_DO_ESPELHO: ModalityId[] = ["loteca"];

export function espelhoParaCaixa(modality: ModalityId, j: EspelhoJson): CaixaJson {
  const dezenas = j.dezenas ?? [];
  // Dupla Sena: as 12 dezenas vêm juntas, as 6 do 1º sorteio e depois as 6 do 2º.
  const dupla = modality === "dupla-sena";
  return {
    numero: j.concurso,
    dataApuracao: j.data,
    dataProximoConcurso: j.dataProximoConcurso,
    numeroConcursoProximo: j.proximoConcurso,
    valorEstimadoProximoConcurso: j.valorEstimadoProximoConcurso,
    listaDezenas: dupla ? dezenas.slice(0, 6) : dezenas,
    listaDezenasSegundoSorteio: dupla ? dezenas.slice(6) : null,
    trevosSorteados: j.trevos ?? null,
    nomeTimeCoracaoMesSorte: j.timeCoracao ?? j.mesSorte ?? null,
    listaRateioPremio: (j.premiacoes ?? []).map((p) => ({ faixa: p.faixa, numeroDeGanhadores: p.ganhadores, valorPremio: p.valorPremio })),
  };
}

export const fetchEspelho: CaixaFetcher = (modality, contest) =>
  withRetry(async (signal) => {
    const url = `${ESPELHO_BASE}/${CAIXA_SLUG[modality]}/${contest ?? "latest"}`;
    const res = await fetch(url, { signal, headers: { accept: "application/json", "user-agent": "JuntaeResultados/1.0" }, cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const j = (await res.json()) as EspelhoJson;
    if (typeof j.concurso !== "number") throw new Error("resposta sem concurso");
    return espelhoParaCaixa(modality, j);
  }, { retries: 2, baseMs: 800, maxMs: 4000, timeoutMs: 10_000 });

/** Busca usada em produção: fonte alternativa; a Caixa só para o que ela não tem (uma tentativa). */
export const fetchResultados: CaixaFetcher = (modality, contest) =>
  FORA_DO_ESPELHO.includes(modality) ? fetchCaixaOnce(modality, contest) : fetchEspelho(modality, contest);
