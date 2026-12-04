import type { NextRequest } from "next/server";
import { analytics, scanQuota } from "@/server/context";
import { json, sameOrigin } from "@/server/http";
import { requireUser } from "@/server/session";
import { MAX_UPLOAD_BYTES, mockOcr, sniffImageMime } from "@/server/scanner/ocr-mock";

const KEY_RE = /^[A-Za-z0-9_-]{8,64}$/;

/**
 * Leitura de comprovante (OCR SIMULADO). Ordem: sessão → validações baratas (tamanho, tipo real) →
 * reserva atômica da cota → leitura → confirma ou cancela. Falhas técnicas e imagens que não são
 * comprovantes NÃO consomem a cota. A imagem é lida em memória e descartada.
 */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);
  const u = await requireUser(req);
  if (!u.ok) return u.response;
  const key = req.headers.get("idempotency-key") ?? "";
  if (!KEY_RE.test(key)) return u.finish(json({ error: "invalid_request", message: "Cabeçalho Idempotency-Key ausente ou inválido" }, 400));
  const declared = Number(req.headers.get("content-length") ?? 0);
  if (declared > MAX_UPLOAD_BYTES + 64 * 1024) return u.finish(json({ error: "too_large", message: "Imagem acima de 8 MB" }, 413));

  let file: File | null = null;
  try {
    const form = await req.formData();
    const f = form.get("imagem");
    file = f instanceof File ? f : null;
  } catch {
    return u.finish(json({ error: "invalid_request", message: "Envie a imagem no campo 'imagem'" }, 400));
  }
  if (!file) return u.finish(json({ error: "invalid_request", message: "Envie a imagem no campo 'imagem'" }, 400));
  if (file.size > MAX_UPLOAD_BYTES) return u.finish(json({ error: "too_large", message: "Imagem acima de 8 MB" }, 413));
  const bytes = new Uint8Array(await file.arrayBuffer());
  const mime = sniffImageMime(bytes);
  if (!mime) return u.finish(json({ error: "unsupported_type", message: "Use uma foto JPG, PNG ou WebP" }, 415));

  const quota = scanQuota();
  const r = await quota.reserve(u.profile.id, u.profile.plan, key);
  if (!r.ok) {
    return u.finish(json({
      error: "quota_exceeded", used: r.used, limit: r.limit,
      message: u.profile.plan === "plus"
        ? `Você usou as ${r.limit} leituras deste mês. A cota renova no dia 1º.`
        : `Você usou as ${r.limit} leituras do plano Free neste mês. Cadastre o jogo manualmente ou conheça o Plus.`,
    }, 429));
  }
  if (r.replay && r.reservation.state === "completed") {
    return u.finish(json({ error: "already_processed", message: "Esta leitura já foi processada", used: r.used, limit: r.limit }, 409));
  }

  const outcome = mockOcr(bytes);
  if (outcome.kind === "technical_failure") {
    await quota.cancel(r.reservation);
    return u.finish(json({ error: "ocr_failed", message: "Não conseguimos ler agora. Tente de novo; esta tentativa não contou na sua cota.", used: await quota.used(u.profile.id), limit: r.limit }, 503));
  }
  if (outcome.kind === "not_a_receipt") {
    await quota.cancel(r.reservation);
    return u.finish(json({ error: "not_a_receipt", message: "A imagem não parece um comprovante. Esta tentativa não contou na sua cota.", used: await quota.used(u.profile.id), limit: r.limit }, 422));
  }
  await quota.complete(r.reservation);
  await analytics().track("primeiro_ocr_valido", `u:${u.profile.id}`, { modality: outcome.modality }, { once: true });
  return u.finish(json({
    status: "read", simulated: true, mime,
    reading: { modality: outcome.modality, numbers: outcome.numbers, contest: outcome.contest, confidence: outcome.confidence, warnings: outcome.warnings, needsReview: outcome.numbers.some((n) => n === null) },
    used: await quota.used(u.profile.id), limit: r.limit,
  }));
}
