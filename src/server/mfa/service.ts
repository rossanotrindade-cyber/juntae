/**
 * Segundo fator OBRIGATÓRIO para a equipe (proprietário, administradores, supervisores, atendentes e
 * operadores). Protocolo de segurança §7/§8: login por WhatsApp sozinho não abre o painel.
 *
 *  - Cadastro: o membro gera um segredo TOTP (cifrado no banco) e confirma com um código do app.
 *  - Uso: a cada 12 h, por aparelho, o painel pede um código do autenticador. A confirmação fica num
 *    cookie HttpOnly assinado e preso à família de sessão (aparelho): não vale em outro aparelho e
 *    morre quando a sessão é encerrada.
 *  - Anti-força-bruta: 5 erros por 15 min por pessoa. Anti-replay: o mesmo código não vale duas vezes.
 *  - Troca do autenticador: só o proprietário zera (ação auditada); ninguém troca o próprio sem ele.
 */
import type { NextRequest, NextResponse } from "next/server";
import type { Sql } from "../db/sql";
import { appEnv } from "../auth/otp-adapter";
import { hmac, safeEqual } from "../auth/crypto";
import { authService } from "../auth/service";
import { db } from "../db/sql";
import { newTotpSecret, openSecret, otpauthUri, sealSecret, verifyTotp } from "./totp";

export const MFA_COOKIE = "jt_mfa";
export const MFA_TTL_MS = 12 * 3600_000;
export const MFA_MAX_FAILS = 5;
export const MFA_FAIL_WINDOW_MS = 15 * 60_000;

/** Exigido em qualquer site publicado (produção e prévias); em desenvolvimento local só com STAFF_MFA_REQUIRED=1. */
export function mfaRequired(env: Record<string, string | undefined> = process.env): boolean {
  if (env.STAFF_MFA_REQUIRED === "0" && appEnv(env) === "development") return false;
  return appEnv(env) !== "development" || env.STAFF_MFA_REQUIRED === "1";
}

export interface MfaRecord { secretSealed: string; enabledAt: number | null; lastStep: number | null }

export interface MfaRepo {
  get(userId: string): Promise<MfaRecord | null>;
  /** Grava um segredo pendente. Recusa (false) se já houver autenticador ativo. */
  putPending(userId: string, secretSealed: string): Promise<boolean>;
  enable(userId: string, step: number, at: number): Promise<boolean>;
  /** Avança o último passo usado só se for maior (atômico: o mesmo código não passa duas vezes). */
  useStep(userId: string, step: number): Promise<boolean>;
  remove(userId: string): Promise<boolean>;
}

export class MemoryMfaRepo implements MfaRepo {
  private rows = new Map<string, MfaRecord>();
  async get(userId: string) { const r = this.rows.get(userId); return r ? { ...r } : null; }
  async putPending(userId: string, secretSealed: string) {
    if (this.rows.get(userId)?.enabledAt) return false;
    this.rows.set(userId, { secretSealed, enabledAt: null, lastStep: null });
    return true;
  }
  async enable(userId: string, step: number, at: number) {
    const r = this.rows.get(userId);
    if (!r || r.enabledAt) return false;
    r.enabledAt = at; r.lastStep = step;
    return true;
  }
  async useStep(userId: string, step: number) {
    const r = this.rows.get(userId);
    if (!r?.enabledAt || (r.lastStep !== null && step <= r.lastStep)) return false;
    r.lastStep = step;
    return true;
  }
  async remove(userId: string) { return this.rows.delete(userId); }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ms = (v: unknown) => (v == null ? null : new Date(v instanceof Date ? v : String(v)).getTime());

export class PgMfaRepo implements MfaRepo {
  constructor(private sql: Sql) {}
  async get(userId: string) {
    if (!UUID.test(userId)) return null;
    const [r] = await this.sql.query<{ secret_sealed: string; enabled_at: unknown; last_step: string | number | null }>(
      "select secret_sealed, enabled_at, last_step from staff_mfa where profile_id = $1", [userId]);
    return r ? { secretSealed: r.secret_sealed, enabledAt: ms(r.enabled_at), lastStep: r.last_step == null ? null : Number(r.last_step) } : null;
  }
  async putPending(userId: string, secretSealed: string) {
    if (!UUID.test(userId)) return false;
    const rows = await this.sql.query(
      `insert into staff_mfa (profile_id, secret_sealed) values ($1, $2)
       on conflict (profile_id) do update set secret_sealed = excluded.secret_sealed, created_at = now(), last_step = null
       where staff_mfa.enabled_at is null returning profile_id`, [userId, secretSealed]);
    return rows.length > 0;
  }
  async enable(userId: string, step: number, at: number) {
    if (!UUID.test(userId)) return false;
    return (await this.sql.query("update staff_mfa set enabled_at = $2, last_step = $3 where profile_id = $1 and enabled_at is null returning profile_id",
      [userId, new Date(at).toISOString(), step])).length > 0;
  }
  async useStep(userId: string, step: number) {
    if (!UUID.test(userId)) return false;
    return (await this.sql.query("update staff_mfa set last_step = $2 where profile_id = $1 and enabled_at is not null and (last_step is null or last_step < $2) returning profile_id",
      [userId, step])).length > 0;
  }
  async remove(userId: string) {
    if (!UUID.test(userId)) return false;
    return (await this.sql.query("delete from staff_mfa where profile_id = $1 returning profile_id", [userId])).length > 0;
  }
}

const g = globalThis as unknown as { __juntaeMfa?: MfaRepo };
export function mfaRepo(): MfaRepo {
  if (!g.__juntaeMfa) { const sql = db(); g.__juntaeMfa = sql ? new PgMfaRepo(sql) : new MemoryMfaRepo(); }
  return g.__juntaeMfa;
}
export function resetMfaForTests() { delete g.__juntaeMfa; }

/* ------------------------------ comprovante ------------------------------ */

function proofSig(userId: string, family: string, exp: number) { return hmac(`mfa-proof:${userId}:${family}:${exp}`); }

export function makeProof(userId: string, family: string, now = Date.now()): string {
  const exp = now + MFA_TTL_MS;
  return `${family}.${exp}.${proofSig(userId, family, exp)}`;
}

export function proofValid(cookie: string | undefined, userId: string, family: string | null, now = Date.now()): boolean {
  if (!cookie || !family) return false;
  const parts = cookie.split(".");
  if (parts.length !== 3) return false;
  const [fam, expS, sig] = parts as [string, string, string];
  const exp = Number(expS);
  if (fam !== family || !Number.isFinite(exp) || exp < now || exp > now + MFA_TTL_MS) return false;
  return safeEqual(sig, proofSig(userId, fam, exp));
}

/** A sessão atual (cookie de sessão + comprovante) confirmou o autenticador nas últimas 12 h? */
export async function mfaSatisfied(userId: string, sessionToken: string | undefined, proofCookie: string | undefined): Promise<boolean> {
  if (!mfaRequired()) return true;
  const family = await authService().currentFamily(sessionToken);
  return proofValid(proofCookie, userId, family);
}

export function setProofCookie(res: NextResponse, value: string) {
  res.cookies.set(MFA_COOKIE, value, { httpOnly: true, secure: appEnv() !== "development", sameSite: "strict", path: "/", maxAge: Math.floor(MFA_TTL_MS / 1000) });
}
export function clearProofCookie(res: NextResponse) {
  res.cookies.set(MFA_COOKIE, "", { httpOnly: true, sameSite: "strict", path: "/", maxAge: 0 });
}
export const proofCookieOf = (req: NextRequest) => req.cookies.get(MFA_COOKIE)?.value;

/* ------------------------------- operações ------------------------------- */

export type MfaFail = { ok: false; code: string; message: string; status: number };
const fail = (code: string, message: string, status = 400): MfaFail => ({ ok: false, code, message, status });

async function tooManyFails(userId: string): Promise<boolean> {
  return (await authService().repo.countSends(`mfa-fail:${userId}`, Date.now() - MFA_FAIL_WINDOW_MS)) >= MFA_MAX_FAILS;
}
async function noteFail(userId: string) { await authService().repo.addSend(`mfa-fail:${userId}`, Date.now()); }

export async function mfaStatus(userId: string) {
  const r = await mfaRepo().get(userId);
  return { enrolled: !!r?.enabledAt, pending: !!r && !r.enabledAt };
}

/** Passo 1 do cadastro: segredo novo (mostrado UMA vez). Recusado se já houver autenticador ativo. */
export async function startEnrollment(userId: string, account: string): Promise<{ ok: true; secret: string; uri: string } | MfaFail> {
  const secret = newTotpSecret();
  if (!(await mfaRepo().putPending(userId, sealSecret(secret)))) return fail("already_enrolled", "Autenticador já cadastrado. Para trocar, peça ao proprietário para zerar.", 409);
  return { ok: true, secret, uri: otpauthUri(secret, account) };
}

/** Confere um código: ativa o cadastro pendente ou valida o uso. */
export async function checkMfaCode(userId: string, code: string, now = Date.now()): Promise<{ ok: true; activated: boolean } | MfaFail> {
  if (await tooManyFails(userId)) return fail("too_many_attempts", "Muitas tentativas. Aguarde 15 minutos.", 429);
  const rec = await mfaRepo().get(userId);
  if (!rec) return fail("not_enrolled", "Cadastre o autenticador primeiro", 409);
  const secret = openSecret(rec.secretSealed);
  if (!secret) return fail("not_enrolled", "Cadastre o autenticador novamente", 409);
  const step = verifyTotp(secret, String(code ?? "").replace(/\s/g, ""), now, rec.lastStep);
  if (step === null) { await noteFail(userId); return fail("wrong_code", "Código incorreto ou já usado", 401); }
  if (!rec.enabledAt) {
    if (!(await mfaRepo().enable(userId, step, now))) return fail("conflict", "Tente de novo", 409);
    return { ok: true, activated: true };
  }
  if (!(await mfaRepo().useStep(userId, step))) { await noteFail(userId); return fail("wrong_code", "Código incorreto ou já usado", 401); }
  return { ok: true, activated: false };
}
