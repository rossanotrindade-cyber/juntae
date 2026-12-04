/** Parâmetros de segurança do ciclo de autenticação. Revisar antes de produção (docs/auth.md). */
export const AUTH_POLICY = {
  otp: {
    length: 6,
    ttlMs: 10 * 60_000,
    maxAttempts: 5,
    resendCooldownMs: 60_000,
    maxSendsPerPhonePerHour: 5,
    maxSendsPerIpPerHour: 20,
  },
  signupTicketTtlMs: 15 * 60_000,
  session: {
    /** Sem uso por este tempo, a sessão expira. */
    idleTtlMs: 90 * 24 * 3600_000,
    /** Mesmo em uso contínuo, um novo código é exigido depois deste tempo. */
    absoluteTtlMs: 365 * 24 * 3600_000,
    /** Token de sessão é rotacionado quando tem mais que isto. */
    rotateAfterMs: 24 * 3600_000,
    cookieName: "jt_session",
  },
} as const;

/** Versões vigentes de termos e política (aceite versionado). */
export const LEGAL_VERSIONS = { terms: "2026-12-dev", privacy: "2026-12-dev" } as const;
