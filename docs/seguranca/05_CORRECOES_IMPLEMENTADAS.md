# 05 — Correções implementadas

| PR | Conteúdo | Situação |
|---|---|---|
| #15 | VULN-01, 02, 03 (críticas) | Publicado em 06/12/2026, verificado no site |
| #16 | VULN-04 a 09 (admin, 2º fator, isolamento) | Publicado em 06/12/2026 |
| #17 | VULN-14, 15, 20, CI de segurança, documentação | Em revisão |

## PR 15 — críticas

| | |
|---|---|
| Causa | `appEnv()` lia só `NEXT_PUBLIC_APP_ENV`; segredo de webhook com valor padrão no código |
| Solução | `appEnv()` considera `VERCEL_ENV` (produção = produção, prévia = homologação); envio simulado não gera código em produção (503); rotas `/api/dev/plano` e `/api/dev/webhook` fechadas também com banco; `webhookSecret()` devolve `null` em site publicado sem segredo ≥ 32; webhook responde 503 e audita |
| Arquivos | `src/server/auth/otp-adapter.ts`, `auth/service.ts`, `auth/crypto.ts`, `billing/subscriptions.ts`, `billing/webhook.ts`, `http.ts`, `admin/readiness.ts`, `app/api/dev/{plano,webhook}/route.ts`, `app/api/uso/route.ts`, `app/planos/page.tsx` |
| Testes | `tests/unit/seguranca.test.ts` (13; 12 falham sem a correção) |
| Regressão | 332 unitários, 291 e2e, build ok |
| Limitação | Novos logins fechados no site principal até a Twilio; sessões existentes continuam |

## PR 16 — admin e isolamento

| | |
|---|---|
| 2º fator | `src/server/mfa/totp.ts` (RFC 6238, AES-256-GCM), `mfa/service.ts` (repositórios, comprovante por aparelho, limites), `app/api/equipe/mfa`, `app/admin/seguranca`, `session.ts` (`requireStaff`, `chatActor`), `admin/page-guard.ts`, `proxy.ts`; migration `20261206000100_seguranca_mfa_equipe.sql` |
| Proprietário/desligamento | `admin/modules.ts` (`isOwner`, regras de concessão/remoção, `mfa_zerar`, encerramento de sessões), `AdminModule.tsx` |
| Chat | `chat/service.ts` (`canReadContent`), `api/chat/[id]`, `ChatRoom.tsx` |
| Enumeração | `auth/service.ts` (`startPhoneChange` com limite) |
| Logout | `components/AccountCard.tsx` |
| Auditoria | `admin.users_viewed` sem termo de busca |
| Testes | `tests/unit/seguranca-equipe.test.ts` (19), `tests/e2e/seguranca.spec.ts` (3 telas) |
| Regressão | 351 unitários, 291 e2e (81 pulados por desenho), build ok |
| Limitação | Recuperação do autenticador depende do proprietário; se o próprio proprietário perder o celular, zerar pelo banco (09) |

## PR 17 — banco, redirect, CI e documentos

| | |
|---|---|
| Banco | `20261206000200_seguranca_funcoes.sql`: `search_path` fixo, `revoke execute` em funções de trigger, `audit_log` somente-inclusão |
| Redirect | `app/entrar/SignInFlow.tsx` (`safeNext` recusa `//`, `/\` e controle) |
| CI | `.github/workflows/seguranca.yml` (npm audit high, typecheck, testes, SBOM, CodeQL security-extended), `.github/dependabot.yml` |
| Testes | `tests/unit/mfa-repo.test.ts` (memória, PGlite e Postgres 16 real) |
| Documentos | `docs/seguranca/01…13` |
