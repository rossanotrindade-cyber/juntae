import { createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";

/**
 * Segredo para HMAC de códigos e tokens. No ambiente lógico de produção é obrigatório (AUTH_SECRET).
 * Em desenvolvimento/staging sem AUTH_SECRET, gera um segredo aleatório por processo: nenhuma credencial fixa no código.
 */
let devSecret: string | null = null;
function secret(): string {
  const s = process.env.AUTH_SECRET;
  if (s && s.length >= 32) return s;
  if (process.env.NEXT_PUBLIC_APP_ENV === "production") {
    throw new Error("AUTH_SECRET ausente ou curto (mínimo 32 caracteres)");
  }
  devSecret ??= randomBytes(32).toString("hex");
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
