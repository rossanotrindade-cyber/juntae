import { createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { appEnv } from "./otp-adapter";

/**
 * Segredo para HMAC de códigos e tokens. No ambiente lógico de produção é obrigatório (AUTH_SECRET).
 * Sem AUTH_SECRET mas com o segredo JWT do Supabase (definido pela integração Supabase↔Vercel), deriva
 * um segredo estável a partir dele: todas as instâncias serverless precisam do MESMO segredo para
 * validar códigos e sessões guardados no banco.
 * Em desenvolvimento local sem nenhum dos dois, gera um segredo aleatório por processo: nenhuma credencial fixa no código.
 */
let devSecret: string | null = null;
let derived: string | null = null;
function secret(): string {
  const s = process.env.AUTH_SECRET;
  if (s && s.length >= 32) return s;
  const jwt = process.env.SUPABASE_JWT_SECRET;
  if (jwt && jwt.length >= 32) return (derived ??= createHmac("sha256", jwt).update("juntae:auth-secret:v1").digest("hex"));
  if (appEnv() === "production") {
    throw new Error("AUTH_SECRET ausente ou curto (mínimo 32 caracteres)");
  }
  // guardado no globalThis: o proxy e as rotas são pacotes separados e precisam do MESMO segredo
  const gs = globalThis as unknown as { __juntaeDevSecret?: string };
  devSecret ??= gs.__juntaeDevSecret ??= randomBytes(32).toString("hex");
  return devSecret;
}

export function hmac(value: string): string {
  return createHmac("sha256", secret()).update(value).digest("base64url");
}

export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

export function randomCode(length: number): string {
  return Array.from({ length }, () => randomInt(0, 10)).join("");
}

/** Chave de 32 bytes derivada do segredo do servidor para um uso específico (ex.: cifrar o segredo do autenticador). */
export function deriveKey(label: string): Buffer {
  return createHmac("sha256", secret()).update(`juntae:key:${label}`).digest();
}
