/**
 * OCR SIMULADO (Fase C). Nenhuma leitura real acontece: o resultado é derivado do conteúdo do arquivo
 * de forma determinística, para testar o fluxo (cota, revisão, erros) sem fingir precisão.
 * Adaptador real recomendado: Google Cloud Vision (alternativa a avaliar: Tesseract.js) — gate: testes
 * com comprovantes reais autorizados.
 *
 * A imagem é processada em memória e descartada; nada é gravado.
 */
import { createHash } from "node:crypto";
import { BET_RULES } from "@/domain/bet-rules";
import { MODALITY_IDS, type ModalityId } from "@/domain/modalities";

export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;

/** MIME real pelos bytes iniciais (não confia na extensão nem no Content-Type). */
export function sniffImageMime(bytes: Uint8Array): "image/jpeg" | "image/png" | "image/webp" | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((b, i) => bytes[i] === b)) return "image/png";
  if (bytes.length >= 12 && String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP") return "image/webp";
  return null;
}

export type OcrOutcome =
  | { kind: "technical_failure" }
  | { kind: "not_a_receipt" }
  | {
      kind: "reading";
      modality: ModalityId;
      /** null = dígito ilegível. NUNCA completamos números faltantes. */
      numbers: (number | null)[];
      contest: number | null;
      confidence: number;
      warnings: string[];
    };

/**
 * Comportamento do mock (documentado para testes):
 *   hash % 10 === 0 → falha técnica (reserva cancelada, não conta)
 *   hash % 10 === 1 → imagem não parece comprovante (reserva cancelada, não conta)
 *   hash % 10 === 2 → leitura com números ilegíveis (exige revisão)
 *   demais          → leitura completa de Mega-Sena, Lotofácil ou Quina
 */
export function mockOcr(bytes: Uint8Array): OcrOutcome {
  const h = createHash("sha256").update(bytes).digest();
  const bucket = h[0]! % 10;
  if (bucket === 0) return { kind: "technical_failure" };
  if (bucket === 1) return { kind: "not_a_receipt" };
  const modality = (["mega-sena", "lotofacil", "quina"] as const)[h[1]! % 3]!;
  if (!MODALITY_IDS.includes(modality)) return { kind: "not_a_receipt" };
  const rule = BET_RULES[modality].rule;
  if (rule.kind !== "pick") return { kind: "not_a_receipt" };
  const picked = new Set<number>();
  let i = 2;
  while (picked.size < rule.marks[0]) {
    picked.add(rule.min + (h[i % h.length]! + i * 7) % (rule.max - rule.min + 1));
    i++;
  }
  const numbers: (number | null)[] = [...picked].sort((a, b) => a - b);
  const warnings: string[] = [];
  if (bucket === 2) {
    numbers[1] = null;
    numbers[numbers.length - 1] = null;
    warnings.push("Alguns números não ficaram legíveis. Confira o comprovante e preencha manualmente.");
  }
  return { kind: "reading", modality, numbers, contest: null, confidence: bucket === 2 ? 0.62 : 0.9, warnings: [...warnings, "Leitura simulada (ambiente de desenvolvimento)."] };
}
