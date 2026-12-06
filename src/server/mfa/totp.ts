/**
 * TOTP (RFC 6238, SHA-1, 6 dígitos, passo de 30 s) — o padrão dos apps autenticadores
 * (Google Authenticator, Microsoft Authenticator, 1Password, Authy). Sem dependências externas.
 */
import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";
import { deriveKey, safeEqual } from "../auth/crypto";

const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export const STEP_MS = 30_000;

export function base32Encode(buf: Buffer): string {
  let bits = 0, value = 0, out = "";
  for (const byte of buf) {
    value = (value << 8) | byte; bits += 8;
    while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(s: string): Buffer {
  const clean = s.toUpperCase().replace(/[\s=-]/g, "");
  let bits = 0, value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    const i = B32.indexOf(ch);
    if (i < 0) throw new Error("base32 inválido");
    value = (value << 5) | i; bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(out);
}

export function newTotpSecret(): string { return base32Encode(randomBytes(20)); }

export function totpAt(secretB32: string, step: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const h = createHmac("sha1", base32Decode(secretB32)).update(counter).digest();
  const o = h[h.length - 1]! & 15;
  const n = ((h[o]! & 127) << 24) | (h[o + 1]! << 16) | (h[o + 2]! << 8) | h[o + 3]!;
  return String(n % 1_000_000).padStart(6, "0");
}

/**
 * Confere o código com tolerância de ±1 passo (relógio do celular). Devolve o passo aceito, ou null.
 * Um passo já usado (lastStep) é recusado: o mesmo código não serve duas vezes (anti-replay).
 */
export function verifyTotp(secretB32: string, code: string, nowMs: number, lastStep: number | null): number | null {
  if (!/^\d{6}$/.test(code)) return null;
  const cur = Math.floor(nowMs / STEP_MS);
  for (const step of [cur - 1, cur, cur + 1]) {
    if (lastStep !== null && step <= lastStep) continue;
    if (safeEqual(totpAt(secretB32, step), code)) return step;
  }
  return null;
}

export function otpauthUri(secretB32: string, account: string): string {
  return `otpauth://totp/${encodeURIComponent(`Juntaê:${account}`)}?secret=${secretB32}&issuer=${encodeURIComponent("Juntaê")}&algorithm=SHA1&digits=6&period=30`;
}

/** O segredo do autenticador fica cifrado no banco (AES-256-GCM, chave derivada de AUTH_SECRET). */
export function sealSecret(secretB32: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", deriveKey("mfa-totp"), iv);
  const enc = Buffer.concat([c.update(secretB32, "utf8"), c.final()]);
  return ["v1", iv.toString("base64url"), c.getAuthTag().toString("base64url"), enc.toString("base64url")].join(".");
}

export function openSecret(sealed: string): string | null {
  try {
    const [v, iv, tag, enc] = sealed.split(".");
    if (v !== "v1" || !iv || !tag || !enc) return null;
    const tagBuf = Buffer.from(tag, "base64url");
    // Etiqueta de autenticação sempre com 16 bytes: impede aceitar etiqueta truncada (forjamento em GCM).
    if (tagBuf.length !== 16) return null;
    const d = createDecipheriv("aes-256-gcm", deriveKey("mfa-totp"), Buffer.from(iv, "base64url"), { authTagLength: 16 });
    d.setAuthTag(tagBuf);
    return Buffer.concat([d.update(Buffer.from(enc, "base64url")), d.final()]).toString("utf8");
  } catch { return null; }
}
