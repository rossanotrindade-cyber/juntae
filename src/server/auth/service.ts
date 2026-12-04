/**
 * Ciclo de autenticação (Fase B, em memória). Mesmo contrato que a implementação Supabase terá.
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

interface OtpRecord { codeHash: string; expiresAt: number; attempts: number; sentAt: number }
interface SessionRecord {
  id: string; userId: string; familyId: string; tokenHash: string;
  createdAt: number; familyCreatedAt: number; lastUsedAt: number;
  rotatedAt?: number; revokedAt?: number; userAgent?: string;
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
  readonly profiles = new Map<string, Profile>();
  private byPhone = new Map<string, string>();
  private otps = new Map<string, OtpRecord>();
  private sends = new Map<string, number[]>(); // chave "phone:..."/"ip:..." → instantes de envio
  private tickets = new Map<string, { phone: string; expiresAt: number }>();
  private sessions = new Map<string, SessionRecord>(); // por tokenHash
  private seq = 0;
  /** Contador de envios de código (custos operacionais). */
  otpSent = 0;

  constructor(
    readonly delivery: OtpDelivery = new MockOtpDelivery(),
    private clock: () => number = () => Date.now(),
  ) {}

  /* --------------------------------- OTP ---------------------------------- */

  private rateLimited(key: string, max: number): boolean {
    const now = this.clock();
    const recent = (this.sends.get(key) ?? []).filter((t) => now - t < 3600_000);
    this.sends.set(key, recent);
    return recent.length >= max;
  }

  async start(phoneInput: string, ip: string): Promise<{ ok: true; masked: string; devCode?: string } | AuthError> {
    const phone = normalizeBrazilianWhatsApp(phoneInput);
    if (!phone.ok) return fail("invalid_phone", phone.error);
    const now = this.clock();
    const existing = this.otps.get(phone.e164);
    if (existing && now - existing.sentAt < AUTH_POLICY.otp.resendCooldownMs) {
      return fail("cooldown", "Aguarde um minuto para pedir um novo código", 429);
    }
    if (this.rateLimited(`phone:${phone.e164}`, AUTH_POLICY.otp.maxSendsPerPhonePerHour) || this.rateLimited(`ip:${ip}`, AUTH_POLICY.otp.maxSendsPerIpPerHour)) {
      return fail("rate_limited", "Muitas tentativas. Tente novamente mais tarde", 429);
    }
    const code = randomCode(AUTH_POLICY.otp.length);
    this.otpSent++;
    await this.delivery.send(phone.e164, code);
    this.otps.set(phone.e164, { codeHash: hmac(`otp:${phone.e164}:${code}`), expiresAt: now + AUTH_POLICY.otp.ttlMs, attempts: 0, sentAt: now });
    this.sends.get(`phone:${phone.e164}`)!.push(now);
    this.sends.get(`ip:${ip}`)!.push(now);
    return { ok: true, masked: phone.masked, ...(exposeDevCode() ? { devCode: code } : {}) };
  }

  verify(phoneInput: string, code: string, userAgent?: string):
    | { ok: true; kind: "session"; token: string; profile: Profile }
    | { ok: true; kind: "signup"; ticket: string }
    | AuthError {
    const phone = normalizeBrazilianWhatsApp(phoneInput);
    if (!phone.ok) return fail("invalid_phone", phone.error);
    const rec = this.otps.get(phone.e164);
    const now = this.clock();
    if (!rec) return fail("no_code", "Peça um código primeiro");
    if (now > rec.expiresAt) { this.otps.delete(phone.e164); return fail("expired", "Código expirado. Peça um novo", 410); }
    if (rec.attempts >= AUTH_POLICY.otp.maxAttempts) { this.otps.delete(phone.e164); return fail("too_many_attempts", "Tentativas esgotadas. Peça um novo código", 429); }
    rec.attempts++;
    if (!/^\d{6}$/.test(String(code)) || !safeEqual(rec.codeHash, hmac(`otp:${phone.e164}:${code}`))) {
      return fail("wrong_code", "Código incorreto", 401);
    }
    this.otps.delete(phone.e164); // uso único
    const userId = this.byPhone.get(phone.e164);
    if (userId) {
      const token = this.createSession(userId, userAgent);
      return { ok: true, kind: "session", token, profile: this.profiles.get(userId)! };
    }
    const ticket = randomToken();
    this.tickets.set(hmac(`ticket:${ticket}`), { phone: phone.e164, expiresAt: now + AUTH_POLICY.signupTicketTtlMs });
    return { ok: true, kind: "signup", ticket };
  }

  completeSignup(input: SignupInput, userAgent?: string): { ok: true; token: string; profile: Profile } | AuthError {
    const key = hmac(`ticket:${input.ticket}`);
    const t = this.tickets.get(key);
    const now = this.clock();
    if (!t || now > t.expiresAt) return fail("invalid_ticket", "Verificação expirada. Comece de novo", 410);
    const nameErr = validateName(input.name);
    if (nameErr) return fail("invalid_name", nameErr);
    if (input.adult !== true) return fail("not_adult", "O Juntaê é exclusivo para maiores de 18 anos");
    if (input.termsVersion !== LEGAL_VERSIONS.terms || input.privacyVersion !== LEGAL_VERSIONS.privacy) {
      return fail("terms_required", "Aceite os termos de uso e a política de privacidade vigentes");
    }
    this.tickets.delete(key);
    if (this.byPhone.has(t.phone)) return fail("already_registered", "Número já cadastrado. Entre com o código", 409);
    const at = new Date(now).toISOString();
    const profile: Profile = {
      id: `u_${++this.seq}_${randomToken(6)}`,
      name: input.name.trim().replace(/\s+/g, " "),
      phoneE164: t.phone, phoneVerifiedAt: at, adultDeclaredAt: at,
      termsVersion: input.termsVersion, privacyVersion: input.privacyVersion,
      marketingConsent: { granted: input.marketingOptIn === true, at },
      plan: "free",
      createdAt: at,
    };
    this.profiles.set(profile.id, profile);
    this.byPhone.set(t.phone, profile.id);
    return { ok: true, token: this.createSession(profile.id, userAgent), profile };
  }

  /* ------------------------------- Sessões -------------------------------- */

  private createSession(userId: string, userAgent?: string, familyId?: string, familyCreatedAt?: number): string {
    const token = randomToken();
    const now = this.clock();
    const rec: SessionRecord = {
      id: `s_${++this.seq}`, userId, familyId: familyId ?? `f_${this.seq}_${randomToken(6)}`,
      tokenHash: hmac(`session:${token}`), createdAt: now, familyCreatedAt: familyCreatedAt ?? now, lastUsedAt: now, userAgent,
    };
    this.sessions.set(rec.tokenHash, rec);
    return token;
  }

  private revokeFamily(familyId: string) {
    const now = this.clock();
    for (const s of this.sessions.values()) if (s.familyId === familyId && !s.revokedAt) s.revokedAt = now;
  }

  /**
   * Valida o token de sessão. Uso cotidiano NÃO pede código: a sessão desliza enquanto houver uso.
   * Token já rotacionado reapresentado = possível roubo → revoga toda a família (todas as gerações).
   */
  authenticate(token: string | undefined): { ok: true; profile: Profile; rotatedToken?: string } | AuthError {
    if (!token) return fail("no_session", "Entre para continuar", 401);
    const rec = this.sessions.get(hmac(`session:${token}`));
    const now = this.clock();
    if (!rec || rec.revokedAt) return fail("invalid_session", "Sessão encerrada. Entre novamente", 401);
    if (rec.rotatedAt) { this.revokeFamily(rec.familyId); return fail("session_reuse", "Sessão encerrada por segurança. Entre novamente", 401); }
    if (now - rec.lastUsedAt > AUTH_POLICY.session.idleTtlMs || now - rec.familyCreatedAt > AUTH_POLICY.session.absoluteTtlMs) {
      rec.revokedAt = now;
      return fail("session_expired", "Sessão expirada. Entre novamente", 401);
    }
    const profile = this.profiles.get(rec.userId);
    if (!profile) return fail("invalid_session", "Sessão encerrada. Entre novamente", 401);
    rec.lastUsedAt = now;
    if (now - rec.createdAt > AUTH_POLICY.session.rotateAfterMs) {
      rec.rotatedAt = now;
      const rotatedToken = this.createSession(rec.userId, rec.userAgent, rec.familyId, rec.familyCreatedAt);
      return { ok: true, profile, rotatedToken };
    }
    return { ok: true, profile };
  }

  /** Validação SEM efeitos colaterais (sem rotação nem revogação), para páginas renderizadas no servidor. */
  peek(token: string | undefined): Profile | null {
    if (!token) return null;
    const rec = this.sessions.get(hmac(`session:${token}`));
    const now = this.clock();
    if (!rec || rec.revokedAt || rec.rotatedAt) return null;
    if (now - rec.lastUsedAt > AUTH_POLICY.session.idleTtlMs || now - rec.familyCreatedAt > AUTH_POLICY.session.absoluteTtlMs) return null;
    return this.profiles.get(rec.userId) ?? null;
  }

  logout(token: string | undefined) {
    if (!token) return;
    const rec = this.sessions.get(hmac(`session:${token}`));
    if (rec) this.revokeFamily(rec.familyId);
  }

  logoutAll(userId: string) {
    const now = this.clock();
    for (const s of this.sessions.values()) if (s.userId === userId && !s.revokedAt) s.revokedAt = now;
  }

  /** Altera o plano. Uso restrito: ferramenta de desenvolvimento agora; webhook verificado na Fase D. */
  setPlan(userId: string, plan: Profile["plan"]) {
    const p = this.profiles.get(userId);
    if (p) p.plan = plan;
  }

  /** Revoga todas as sessões de todas as famílias do usuário (ação administrativa auditada). */
  revokeAllSessions(userId: string) { this.logoutAll(userId); }

  activeSessions(userId: string) {
    return [...this.sessions.values()].filter((s) => s.userId === userId && !s.revokedAt && !s.rotatedAt).length;
  }
}

/** Instância única do processo (dev). Em produção será substituída pelo adaptador Supabase. */
const g = globalThis as unknown as { __juntaeAuth?: AuthService };
export function authService(): AuthService {
  g.__juntaeAuth ??= new AuthService();
  return g.__juntaeAuth;
}
