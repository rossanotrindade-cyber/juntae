/**
 * Ciclo de autenticação. Lógica única; armazenamento em memória (dev) ou Postgres (repo.ts).
 *
 *  1. start(phone)      → envia código (rate limit por telefone e IP, cooldown de reenvio)
 *  2. verify(phone,code)→ usuário existente: cria sessão | novo: devolve ticket de cadastro
 *  3. completeSignup    → nome + 18+ + termos/política versionados (+ marketing opcional) → cria sessão
 *  4. authenticate      → valida sessão; rotaciona token antigo; detecta reuso e revoga a família
 *  5. logout / logoutAll→ revogação
 *
 * Códigos, tokens e tickets são guardados apenas como HMAC. Nada disso vai para log.
 */
import { AUTH_POLICY, LEGAL_VERSIONS } from "./policy";
import { hmac, randomCode, randomToken, safeEqual } from "./crypto";
import { normalizeBrazilianWhatsApp } from "./phone";
import { exposeDevCode, MockOtpDelivery, type OtpDelivery } from "./otp-adapter";
import { MemoryAuthRepo, PgAuthRepo, type AuthRepo } from "./repo";
import { db } from "../db/sql";

export interface Profile {
  id: string;
  name: string;
  phoneE164: string;
  phoneVerifiedAt: string;
  adultDeclaredAt: string;
  termsVersion: string;
  privacyVersion: string;
  marketingConsent: { granted: boolean; at: string };
  /** Plano vigente. Na Fase D passa a vir de assinatura confirmada por webhook. */
  plan: "free" | "plus";
  createdAt: string;
}

export type AuthError = { ok: false; code: string; message: string; status: number };
const fail = (code: string, message: string, status = 400): AuthError => ({ ok: false, code, message, status });

export interface SignupInput {
  ticket: string;
  name: string;
  adult: boolean;
  termsVersion: string;
  privacyVersion: string;
  marketingOptIn?: boolean;
}

export function validateName(name: string): string | null {
  const n = String(name ?? "").trim().replace(/\s+/g, " ");
  if (n.length < 2 || n.length > 80) return "Informe seu nome (2 a 80 caracteres)";
  if (/[<>{}\[\]\\/@#$%^*=+|~`"]/.test(n) || /\d/.test(n)) return "Use apenas letras no nome";
  return null;
}

export class AuthService {
  readonly repo: AuthRepo;
  constructor(
    readonly delivery: OtpDelivery = new MockOtpDelivery(),
    private clock: () => number = () => Date.now(),
    repo?: AuthRepo,
  ) {
    this.repo = repo ?? new MemoryAuthRepo();
  }

  /* --------------------------------- OTP ---------------------------------- */

  private async rateLimited(key: string, max: number): Promise<boolean> {
    return (await this.repo.countSends(key, this.clock() - 3600_000)) >= max;
  }

  async start(phoneInput: string, ip: string): Promise<{ ok: true; masked: string; devCode?: string } | AuthError> {
    const phone = normalizeBrazilianWhatsApp(phoneInput);
    if (!phone.ok) return fail("invalid_phone", phone.error);
    const now = this.clock();
    const existing = await this.repo.getOtp(phone.e164);
    if (existing && now - existing.sentAt < AUTH_POLICY.otp.resendCooldownMs) {
      return fail("cooldown", "Aguarde um minuto para pedir um novo código", 429);
    }
    if (await this.rateLimited(`phone:${phone.e164}`, AUTH_POLICY.otp.maxSendsPerPhonePerHour) || await this.rateLimited(`ip:${ip}`, AUTH_POLICY.otp.maxSendsPerIpPerHour)) {
      return fail("rate_limited", "Muitas tentativas. Tente novamente mais tarde", 429);
    }
    const code = randomCode(AUTH_POLICY.otp.length);
    await this.repo.increment("otp_sent");
    await this.delivery.send(phone.e164, code);
    await this.repo.putOtp(phone.e164, { codeHash: hmac(`otp:${phone.e164}:${code}`), expiresAt: now + AUTH_POLICY.otp.ttlMs, attempts: 0, sentAt: now });
    await this.repo.addSend(`phone:${phone.e164}`, now);
    await this.repo.addSend(`ip:${ip}`, now);
    return { ok: true, masked: phone.masked, ...(exposeDevCode() ? { devCode: code } : {}) };
  }

  async verify(phoneInput: string, code: string, userAgent?: string): Promise<
    | { ok: true; kind: "session"; token: string; profile: Profile }
    | { ok: true; kind: "signup"; ticket: string }
    | AuthError> {
    const phone = normalizeBrazilianWhatsApp(phoneInput);
    if (!phone.ok) return fail("invalid_phone", phone.error);
    const current = await this.repo.getOtp(phone.e164);
    const now = this.clock();
    if (!current) return fail("no_code", "Peça um código primeiro");
    if (now > current.expiresAt) { await this.repo.deleteOtp(phone.e164); return fail("expired", "Código expirado. Peça um novo", 410); }
    if (current.attempts >= AUTH_POLICY.otp.maxAttempts) { await this.repo.deleteOtp(phone.e164); return fail("too_many_attempts", "Tentativas esgotadas. Peça um novo código", 429); }
    // incremento atômico: tentativas paralelas não escapam do limite
    const rec = await this.repo.bumpOtpAttempts(phone.e164);
    if (!rec) return fail("no_code", "Peça um código primeiro");
    if (rec.attempts > AUTH_POLICY.otp.maxAttempts) { await this.repo.deleteOtp(phone.e164); return fail("too_many_attempts", "Tentativas esgotadas. Peça um novo código", 429); }
    if (!/^\d{6}$/.test(String(code)) || !safeEqual(rec.codeHash, hmac(`otp:${phone.e164}:${code}`))) {
      return fail("wrong_code", "Código incorreto", 401);
    }
    if (!(await this.repo.consumeOtp(phone.e164, rec.codeHash))) return fail("no_code", "Peça um código primeiro"); // uso único
    const userId = await this.repo.profileIdByPhone(phone.e164);
    if (userId) {
      const profile = await this.repo.profileById(userId);
      if (profile) {
        const token = await this.createSession(userId, userAgent);
        return { ok: true, kind: "session", token, profile };
      }
    }
    const ticket = randomToken();
    await this.repo.putTicket(hmac(`ticket:${ticket}`), phone.e164, now + AUTH_POLICY.signupTicketTtlMs);
    return { ok: true, kind: "signup", ticket };
  }

  async completeSignup(input: SignupInput, userAgent?: string): Promise<{ ok: true; token: string; profile: Profile } | AuthError> {
    const nameErr = validateName(input.name);
    if (nameErr) return fail("invalid_name", nameErr);
    if (input.adult !== true) return fail("not_adult", "O Juntaê é exclusivo para maiores de 18 anos");
    if (input.termsVersion !== LEGAL_VERSIONS.terms || input.privacyVersion !== LEGAL_VERSIONS.privacy) {
      return fail("terms_required", "Aceite os termos de uso e a política de privacidade vigentes");
    }
    // validações antes de consumir o ticket: um erro de formulário não obriga a pedir novo código
    const t = await this.repo.takeTicket(hmac(`ticket:${input.ticket}`));
    const now = this.clock();
    if (!t || now > t.expiresAt) return fail("invalid_ticket", "Verificação expirada. Comece de novo", 410);
    const at = new Date(now).toISOString();
    const profile = await this.repo.insertProfile({
      name: input.name.trim().replace(/\s+/g, " "),
      phoneE164: t.phone, phoneVerifiedAt: at, adultDeclaredAt: at,
      termsVersion: input.termsVersion, privacyVersion: input.privacyVersion,
      marketingConsent: { granted: input.marketingOptIn === true, at },
      createdAt: at,
    });
    if (!profile) return fail("already_registered", "Número já cadastrado. Entre com o código", 409);
    return { ok: true, token: await this.createSession(profile.id, userAgent), profile };
  }

  /* ------------------------------- Sessões -------------------------------- */

  private async createSession(userId: string, userAgent?: string, familyId?: string, familyCreatedAt?: number): Promise<string> {
    const token = randomToken();
    const now = this.clock();
    await this.repo.insertSession({
      userId, familyId, tokenHash: hmac(`session:${token}`), createdAt: now, familyCreatedAt: familyCreatedAt ?? now, lastUsedAt: now, userAgent,
    });
    return token;
  }

  /**
   * Valida o token de sessão. Uso cotidiano NÃO pede código: a sessão desliza enquanto houver uso.
   * Token já rotacionado reapresentado = possível roubo → revoga toda a família (todas as gerações).
   */
  async authenticate(token: string | undefined): Promise<{ ok: true; profile: Profile; rotatedToken?: string } | AuthError> {
    if (!token) return fail("no_session", "Entre para continuar", 401);
    const rec = await this.repo.sessionByHash(hmac(`session:${token}`));
    const now = this.clock();
    if (!rec || rec.revokedAt) return fail("invalid_session", "Sessão encerrada. Entre novamente", 401);
    if (rec.rotatedAt) { await this.repo.revokeFamily(rec.familyId, now); return fail("session_reuse", "Sessão encerrada por segurança. Entre novamente", 401); }
    if (now - rec.lastUsedAt > AUTH_POLICY.session.idleTtlMs || now - rec.familyCreatedAt > AUTH_POLICY.session.absoluteTtlMs) {
      await this.repo.revokeSession(rec.id, now);
      return fail("session_expired", "Sessão expirada. Entre novamente", 401);
    }
    const profile = await this.repo.profileById(rec.userId);
    if (!profile) return fail("invalid_session", "Sessão encerrada. Entre novamente", 401);
    await this.repo.touchSession(rec.id, now);
    if (now - rec.createdAt > AUTH_POLICY.session.rotateAfterMs && (await this.repo.markRotated(rec.id, now))) {
      const rotatedToken = await this.createSession(rec.userId, rec.userAgent, rec.familyId, rec.familyCreatedAt);
      return { ok: true, profile, rotatedToken };
    }
    // markRotated falso = requisição paralela já rotacionou; esta segue válida sem novo token
    return { ok: true, profile };
  }

  /** Validação SEM efeitos colaterais (sem rotação nem revogação), para páginas renderizadas no servidor. */
  async peek(token: string | undefined): Promise<Profile | null> {
    if (!token) return null;
    const rec = await this.repo.sessionByHash(hmac(`session:${token}`));
    const now = this.clock();
    if (!rec || rec.revokedAt || rec.rotatedAt) return null;
    if (now - rec.lastUsedAt > AUTH_POLICY.session.idleTtlMs || now - rec.familyCreatedAt > AUTH_POLICY.session.absoluteTtlMs) return null;
    return this.repo.profileById(rec.userId);
  }

  async logout(token: string | undefined) {
    if (!token) return;
    const rec = await this.repo.sessionByHash(hmac(`session:${token}`));
    if (rec) await this.repo.revokeFamily(rec.familyId, this.clock());
  }

  async logoutAll(userId: string) { await this.repo.revokeUser(userId, this.clock()); }

  /** Altera o plano. Uso restrito: ferramenta de desenvolvimento e webhook verificado. */
  async setPlan(userId: string, plan: Profile["plan"]) { await this.repo.setPlan(userId, plan, this.clock()); }

  /** Revoga todas as sessões de todas as famílias do usuário (ação administrativa auditada). */
  async revokeAllSessions(userId: string) { await this.logoutAll(userId); }

  activeSessions(userId: string) { return this.repo.countActiveSessions(userId); }
  getProfile(userId: string) { return this.repo.profileById(userId); }
  listProfiles() { return this.repo.listProfiles(); }
  /** Envios de código (custos operacionais). */
  otpSentCount() { return this.repo.counter("otp_sent"); }
}

/** Instância única do processo: banco quando configurado, memória em desenvolvimento/testes. */
const g = globalThis as unknown as { __juntaeAuth?: AuthService };
export function authService(): AuthService {
  if (!g.__juntaeAuth) {
    const sql = db();
    g.__juntaeAuth = new AuthService(undefined, undefined, sql ? new PgAuthRepo(sql) : new MemoryAuthRepo());
  }
  return g.__juntaeAuth;
}
