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
import { appEnv, createOtpDelivery, exposeDevCode, MockOtpDelivery, type OtpDelivery } from "./otp-adapter";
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
    // VULN-01: com o envio simulado, o código só existe na tela. Em produção isso daria acesso a
    // QUALQUER conta só pelo número. Fail-closed: sem provedor real, ninguém recebe código novo
    // (quem já está conectado continua). Volta sozinho quando o WhatsApp real estiver ligado.
    if (this.delivery.kind === "mock" && appEnv() === "production") {
      return fail("otp_unavailable", "Entrar com código está temporariamente indisponível. Quem já entrou continua conectado.", 503);
    }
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
    // Com a Twilio, ela gera e confere o código; guardamos só um marcador para validade, tentativas e uso único.
    const code = this.delivery.managesCode ? "" : randomCode(AUTH_POLICY.otp.length);
    try {
      await this.delivery.send(phone.e164, code);
    } catch {
      return fail("send_failed", "Não foi possível enviar o código agora. Tente de novo em instantes", 502);
    }
    await this.repo.increment("otp_sent");
    const codeHash = this.delivery.managesCode ? `provider:${randomToken(16)}` : hmac(`otp:${phone.e164}:${code}`);
    await this.repo.putOtp(phone.e164, { codeHash, expiresAt: now + AUTH_POLICY.otp.ttlMs, attempts: 0, sentAt: now });
    await this.repo.addSend(`phone:${phone.e164}`, now);
    await this.repo.addSend(`ip:${ip}`, now);
    return { ok: true, masked: phone.masked, ...(exposeDevCode() && code ? { devCode: code } : {}) };
  }

  /** Confere o código (tentativas atômicas, uso único). Usado no login, na troca de número e na recuperação. */
  private async checkCode(phoneInput: string, code: string): Promise<{ ok: true; e164: string } | AuthError> {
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
    if (!/^\d{6}$/.test(String(code))) return fail("wrong_code", "Código incorreto", 401);
    if (rec.codeHash.startsWith("provider:")) {
      let approved = false;
      try { approved = !!(await this.delivery.check?.(phone.e164, String(code))); } catch {
        return fail("check_failed", "Não foi possível conferir o código agora. Tente de novo em instantes", 502);
      }
      if (!approved) return fail("wrong_code", "Código incorreto", 401);
    } else if (!safeEqual(rec.codeHash, hmac(`otp:${phone.e164}:${code}`))) {
      return fail("wrong_code", "Código incorreto", 401);
    }
    if (!(await this.repo.consumeOtp(phone.e164, rec.codeHash))) return fail("no_code", "Peça um código primeiro"); // uso único
    return { ok: true, e164: phone.e164 };
  }

  async verify(phoneInput: string, code: string, userAgent?: string): Promise<
    | { ok: true; kind: "session"; token: string; profile: Profile }
    | { ok: true; kind: "signup"; ticket: string }
    | AuthError> {
    const checked = await this.checkCode(phoneInput, code);
    if (!checked.ok) return checked;
    const phone = { e164: checked.e164 };
    const now = this.clock();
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

  /* ------------------------- Conta do titular (LGPD) ------------------------- */

  async updateName(userId: string, name: string): Promise<{ ok: true } | AuthError> {
    const err = validateName(name);
    if (err) return fail("invalid_name", err);
    await this.repo.updateName(userId, name.trim().replace(/\s+/g, " "), this.clock());
    return { ok: true };
  }

  async setMarketing(userId: string, granted: boolean) { await this.repo.setMarketing(userId, granted === true, this.clock()); }
  consentHistory(userId: string) { return this.repo.consentHistory(userId); }

  /** Família (aparelho) da sessão atual, para marcar "este aparelho" e não desconectá-lo por engano. */
  async currentFamily(token: string | undefined): Promise<string | null> {
    if (!token) return null;
    return (await this.repo.sessionByHash(hmac(`session:${token}`)))?.familyId ?? null;
  }

  /** Aparelhos conectados (sessões vigentes, sem as expiradas). */
  async devices(userId: string) {
    const now = this.clock();
    return (await this.repo.listSessions(userId))
      .filter((s) => now - s.lastUsedAt <= AUTH_POLICY.session.idleTtlMs && now - s.familyCreatedAt <= AUTH_POLICY.session.absoluteTtlMs)
      .map((s) => ({ id: s.familyId, since: new Date(s.familyCreatedAt).toISOString(), lastUsedAt: new Date(s.lastUsedAt).toISOString(), device: describeDevice(s.userAgent) }));
  }

  revokeDevice(userId: string, familyId: string) { return this.repo.revokeFamilyOf(userId, familyId, this.clock()); }

  /**
   * Troca de número, passo 1: o titular logado pede código para o número NOVO.
   * Número de outra conta é recusado (ninguém "toma" um número já cadastrado).
   */
  async startPhoneChange(userId: string, phoneInput: string, ip: string) {
    const phone = normalizeBrazilianWhatsApp(phoneInput);
    if (!phone.ok) return fail("invalid_phone", phone.error);
    // VULN-06: a resposta "já tem cadastro" revelaria quem é cliente. Limite por conta antes da consulta.
    const key = `phone-change:${userId}`;
    if (await this.rateLimited(key, AUTH_POLICY.otp.maxSendsPerPhonePerHour)) return fail("rate_limited", "Muitas tentativas. Tente novamente mais tarde", 429);
    await this.repo.addSend(key, this.clock());
    const owner = await this.repo.profileIdByPhone(phone.e164);
    if (owner === userId) return fail("same_phone", "Este já é o seu número");
    if (owner) return fail("phone_taken", "Este número já tem cadastro. Use outro número", 409);
    return this.start(phone.e164, ip);
  }

  /** Passo 2: código do número novo confere → troca, encerra as sessões e abre uma nova neste aparelho. */
  async confirmPhoneChange(userId: string, phoneInput: string, code: string, userAgent?: string): Promise<{ ok: true; token: string; profile: Profile } | AuthError> {
    const checked = await this.checkCode(phoneInput, code);
    if (!checked.ok) return checked;
    if (!(await this.repo.changePhone(userId, checked.e164, this.clock()))) return fail("phone_taken", "Este número já tem cadastro. Use outro número", 409);
    await this.repo.revokeUser(userId, this.clock());
    const token = await this.createSession(userId, userAgent);
    const profile = await this.repo.profileById(userId);
    return { ok: true, token, profile: profile! };
  }

  /**
   * Recuperação quando o titular perdeu o número antigo (mecanismo excepcional, docs/conta.md):
   * confirma o número NOVO por código e abre um pedido que a equipe analisa manualmente.
   * A resposta é a mesma exista ou não conta no número antigo (não revela quem tem cadastro).
   */
  async requestRecovery(input: { oldPhone: string; newPhone: string; code: string; name: string }): Promise<{ ok: true } | AuthError> {
    const old = normalizeBrazilianWhatsApp(input.oldPhone);
    if (!old.ok) return fail("invalid_phone", old.error);
    const nameErr = validateName(input.name);
    if (nameErr) return fail("invalid_name", nameErr);
    const checked = await this.checkCode(input.newPhone, input.code);
    if (!checked.ok) return checked;
    if (checked.e164 === old.e164) return fail("same_phone", "Se você ainda usa este número, basta entrar com o código");
    if (await this.repo.profileIdByPhone(checked.e164)) return fail("phone_taken", "O número novo já tem cadastro. Use outro número", 409);
    const userId = await this.repo.profileIdByPhone(old.e164);
    if (userId) await this.repo.insertRecovery({ userId, newPhone: checked.e164, nameGiven: input.name.trim().replace(/\s+/g, " "), atMs: this.clock() });
    return { ok: true };
  }

  listRecoveries(status?: "pending" | "approved" | "rejected") { return this.repo.listRecoveries(status); }

  /** Decisão da equipe. Aprovar troca o número (se continuar livre) e encerra todas as sessões. */
  async decideRecovery(id: string, approve: boolean, by: string): Promise<{ ok: true; outcome: string } | AuthError> {
    const req = await this.repo.getRecovery(id);
    if (!req || req.status !== "pending") return fail("not_pending", "Pedido não está mais pendente", 409);
    if (!approve) {
      const r = await this.repo.decideRecovery(id, "rejected", by, "recusado pela equipe", this.clock());
      return r ? { ok: true, outcome: "rejected" } : fail("not_pending", "Pedido não está mais pendente", 409);
    }
    const owner = await this.repo.profileIdByPhone(req.newPhone);
    if (owner && owner !== req.userId) return fail("phone_taken", "O número novo passou a ter outro cadastro; recuse e peça um novo pedido ao titular", 409);
    const r = await this.repo.decideRecovery(id, "approved", by, "aprovado pela equipe", this.clock());
    if (!r) return fail("not_pending", "Pedido não está mais pendente", 409);
    if (!(await this.repo.changePhone(req.userId, req.newPhone, this.clock()))) {
      return fail("phone_taken", "O número novo passou a ter outro cadastro; peça um novo pedido ao titular", 409);
    }
    await this.repo.revokeUser(req.userId, this.clock());
    return { ok: true, outcome: "approved" };
  }

  /** Remove o perfil e as sessões. A remoção dos dados ligados fica em account.ts. */
  deleteProfile(userId: string) { return this.repo.deleteProfile(userId); }

  activeSessions(userId: string) { return this.repo.countActiveSessions(userId); }
  getProfile(userId: string) { return this.repo.profileById(userId); }
  listProfiles() { return this.repo.listProfiles(); }
  /** Envios de código (custos operacionais). */
  otpSentCount() { return this.repo.counter("otp_sent"); }
}

/** Descrição curta e sem identificadores do aparelho, a partir do user-agent. */
export function describeDevice(ua?: string): string {
  if (!ua) return "Aparelho desconhecido";
  const os = /iPhone|iPad/.test(ua) ? "iPhone/iPad" : /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows" : /Mac OS X|Macintosh/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux" : "Outro sistema";
  const browser = /Edg\//.test(ua) ? "Edge" : /SamsungBrowser/.test(ua) ? "Samsung Internet" : /CriOS|Chrome\//.test(ua) ? "Chrome" : /FxiOS|Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "navegador";
  return `${browser} em ${os}`;
}

/** Instância única do processo: banco quando configurado, memória em desenvolvimento/testes. */
const g = globalThis as unknown as { __juntaeAuth?: AuthService };
export function authService(): AuthService {
  if (!g.__juntaeAuth) {
    const sql = db();
    g.__juntaeAuth = new AuthService(createOtpDelivery(), undefined, sql ? new PgAuthRepo(sql) : new MemoryAuthRepo());
  }
  return g.__juntaeAuth;
}
