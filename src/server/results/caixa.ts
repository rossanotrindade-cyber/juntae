/**
 * Coletor de resultados a partir da informação PÚBLICA do portal de loterias da Caixa
 * (o mesmo JSON que alimenta a página loterias.caixa.gov.br, sem login nem chave).
 * Decisão do proprietário (05/12/2026): usar apenas dados públicos, sem pedido de autorização.
 *
 * Cuidados:
 *  - fonte não documentada: o formato pode mudar sem aviso. Tudo passa por normalize() + validateDraw()
 *    antes de publicar; o que não bater é rejeitado e registrado, nunca "corrigido" por suposição;
 *  - poucas requisições por execução, com tempo limite e novas tentativas espaçadas;
 *  - se a fonte falhar, o app continua mostrando o último resultado guardado.
 */
import { BET_RULES } from "@/domain/bet-rules";
import { MONTHS_PT, type ModalityId } from "@/domain/modalities";
import { withRetry, type RawResult } from "@/domain/ingestion";

export const CAIXA_BASE = "https://servicebus2.caixa.gov.br/portaldeloterias/api";

/** Nome de cada modalidade no endereço público. */
export const CAIXA_SLUG: Record<ModalityId, string> = {
  "mega-sena": "megasena", lotofacil: "lotofacil", quina: "quina", lotomania: "lotomania", timemania: "timemania",
  "dupla-sena": "duplasena", federal: "federal", loteca: "loteca", "dia-de-sorte": "diadesorte",
  "super-sete": "supersete", "mais-milionaria": "maismilionaria",
};

/** Campos usados do JSON público (o resto é ignorado). */
export interface CaixaJson {
  numero?: number;
  dataApuracao?: string;
  dataProximoConcurso?: string;
  numeroConcursoProximo?: number;
  valorEstimadoProximoConcurso?: number;
  listaDezenas?: string[] | null;
  listaDezenasSegundoSorteio?: string[] | null;
  trevosSorteados?: string[] | null;
  nomeTimeCoracaoMesSorte?: string | null;
  listaRateioPremio?: { faixa: number; numeroDeGanhadores: number; valorPremio: number }[] | null;
  listaResultadoEquipeEsportiva?: { nuSequencial: number; nomeEquipeUm: string; nuGolEquipeUm: number | null; nomeEquipeDois: string; nuGolEquipeDois: number | null }[] | null;
}

const clean = (s: string | null | undefined) => (s ?? "").replace(/\u0000/g, "").trim();
const strip = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

function brToIso(d: string | undefined): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec((d ?? "").trim());
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
}

/** Converte o JSON público no formato bruto do app. Não valida (normalize faz isso). */
export function parseCaixa(modality: ModalityId, j: CaixaJson): RawResult {
  const dezenas = j.listaDezenas ?? [];
  const segments: RawResult["segments"] = [];
  switch (modality) {
    case "dupla-sena":
      segments.push({ key: "sorteio1", values: dezenas }, { key: "sorteio2", values: j.listaDezenasSegundoSorteio ?? [] });
      break;
    case "mais-milionaria":
      segments.push({ key: "dezenas", values: dezenas }, { key: "trevos", values: j.trevosSorteados ?? [] });
      break;
    case "timemania":
      // A fonte traz o nome do time, não a posição dele na lista oficial: guardamos o nome (posição 0).
      segments.push({ key: "dezenas", values: dezenas }, { key: "time", value: 0, name: clean(j.nomeTimeCoracaoMesSorte) });
      break;
    case "dia-de-sorte": {
      const name = strip(clean(j.nomeTimeCoracaoMesSorte));
      const month = MONTHS_PT.findIndex((m) => strip(m) === name) + 1;
      segments.push({ key: "dezenas", values: dezenas }, { key: "mes", value: month || NaN });
      break;
    }
    case "federal":
      // Bilhetes de 5 algarismos chegam com um zero à esquerda ("059034" → "59034").
      segments.push({ key: "bilhetes", values: dezenas.map((t) => (/^0\d{5}$/.test(t) ? t.slice(1) : t)) });
      break;
    case "super-sete":
      segments.push({ key: "colunas", values: dezenas });
      break;
    case "loteca":
      segments.push({
        key: "partidas",
        values: [...(j.listaResultadoEquipeEsportiva ?? [])].sort((a, b) => a.nuSequencial - b.nuSequencial).map((m) => {
          const h = m.nuGolEquipeUm, a = m.nuGolEquipeDois;
          const outcome = h === null || a === null || h === undefined || a === undefined ? "?" : h > a ? "1" : h < a ? "2" : "X";
          return { home: clean(m.nomeEquipeUm), away: clean(m.nomeEquipeDois), outcome };
        }),
      });
      break;
    default:
      segments.push({ key: "dezenas", values: dezenas });
  }

  const tiers = BET_RULES[modality].tiers;
  const rateio = [...(j.listaRateioPremio ?? [])].sort((a, b) => a.faixa - b.faixa);
  const empty = rateio.length === 0 || rateio.every((r) => !r.numeroDeGanhadores && !r.valorPremio);
  const prizes = empty || rateio.length !== tiers.length ? null : rateio.map((r, i) => ({
    tierId: tiers[i]!.id, tier: tiers[i]!.label, winners: r.numeroDeGanhadores, amountEach: r.valorPremio,
  }));

  const nextDate = brToIso(j.dataProximoConcurso);
  return {
    modality,
    contest: j.numero ?? NaN,
    date: j.dataApuracao ?? "",
    segments,
    prizes,
    nextDraw: nextDate && j.numeroConcursoProximo ? { number: j.numeroConcursoProximo, date: nextDate, estimatedPrize: Math.max(0, Number(j.valorEstimadoProximoConcurso) || 0) } : null,
  };
}

export type CaixaFetcher = (modality: ModalityId, contest?: number) => Promise<CaixaJson>;

/** Busca o JSON público (último concurso ou um número específico). */
function caixaFetcher(retries: number): CaixaFetcher {
  return (modality, contest) =>
    withRetry(async (signal) => {
      const url = `${CAIXA_BASE}/${CAIXA_SLUG[modality]}${contest ? `/${contest}` : ""}`;
      const res = await fetch(url, { signal, headers: { accept: "application/json", "user-agent": "JuntaeResultados/1.0" }, cache: "no-store" });
      if (!res.ok) {
        // Ajuda a diagnosticar bloqueios (ex.: firewall da fonte): servidor que respondeu e início do texto.
        const hint = (await res.text().catch(() => "")).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 60);
        throw new Error(`HTTP ${res.status}${res.headers.get("server") ? ` ${res.headers.get("server")}` : ""}${hint ? `: ${hint}` : ""}`);
      }
      const j = (await res.json()) as CaixaJson & { ExceptionMessage?: string };
      if (j.ExceptionMessage || typeof j.numero !== "number") throw new Error("resposta sem concurso");
      return j;
    }, { retries, baseMs: 800, maxMs: 4000, timeoutMs: 10_000 });
}

export const fetchCaixa = caixaFetcher(2);
/** Uma única tentativa: a Caixa costuma recusar servidores de nuvem, não adianta insistir. */
export const fetchCaixaOnce = caixaFetcher(0);
