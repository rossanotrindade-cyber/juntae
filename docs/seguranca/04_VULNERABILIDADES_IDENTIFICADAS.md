# 04 — Vulnerabilidades identificadas

CVSS 3.1 (base) quando aplicável, ajustado pelo impacto real no negócio. Status em 06/12/2026.

## Resumo

| Gravidade | Encontradas | Corrigidas | Pendentes |
|---|---|---|---|
| CRÍTICO | 3 | 3 | 0 |
| ALTO | 3 | 2 | 1 (VULN-11 teste de restauração) |
| MÉDIO | 12 | 7 | 5 |
| BAIXO | 4 | 1 | 3 |
| INFORMATIVO | 5 | — | — |

## CRÍTICO

**VULN-01 — Login em qualquer conta só pelo número (código devolvido pela API em produção).** CVSS ≈ 9.8 (AV:N/AC:L/PR:N/UI:N/C:H/I:H/A:H). O ambiente lógico dependia só de `NEXT_PUBLIC_APP_ENV`, ausente na Vercel; o site principal rodava como "desenvolvimento" e `/api/auth/start`, `/api/auth/recuperar` e `/api/conta/numero` devolviam o código. Com o número do proprietário, um atacante virava administrador e via a carteira. **Causa:** decisão de segurança apoiada em variável manual, sem fail-closed. **Corrigido (PR 15):** `appEnv()` usa `VERCEL_ENV`; com envio simulado, produção não gera código. Verificado no site em 06/12 (503 `otp_unavailable`).

**VULN-02 — Plus grátis por ferramenta de desenvolvimento ativa.** CVSS ≈ 8.1. `/api/dev/plano` e `/api/dev/webhook` respondiam no site principal (400 em vez de 404). **Corrigido (PR 15):** fechadas em produção e em qualquer ambiente com banco. Verificado no site (404).

**VULN-03 — Webhook de pagamento aceitava segredo público.** CVSS ≈ 9.1. Sem `BILLING_WEBHOOK_SECRET`, o webhook usava o segredo fixo do código-fonte (repositório público). **Corrigido (PR 15):** webhook desligado (503, auditado) até existir segredo próprio ≥ 32 caracteres. Verificado no site (503).

## ALTO

**VULN-04 — Escalada e abuso de permissões no admin.** Um administrador podia remover o proprietário, alterar o próprio papel e criar administradores; remover alguém não encerrava as sessões. **Corrigido (PR 16).**

**VULN-05 — Equipe sem segundo fator.** O painel abria só com a sessão do WhatsApp (risco de SIM swap, aparelho roubado). **Corrigido (PR 16):** TOTP obrigatório em site publicado, por aparelho, 12 h, anti-replay, limite de erros.

**VULN-11 — Backup sem teste de restauração.** Há backups diários (Supabase, físicos, 7 dias), mas nenhum teste de restauração foi feito. Pelo protocolo, backup não testado não é proteção comprovada. **Pendente** (10 e 11): exige restaurar em projeto isolado (custo) ou dump lógico restaurado fora da produção.

## MÉDIO

| ID | Problema | Status |
|---|---|---|
| VULN-06 | Troca de número revelava sem limite se um telefone tem cadastro (enumeração) | Corrigido (PR 16) |
| VULN-07 | Atendente lia mensagens e anexos da fila sem assumir | Corrigido (PR 16) |
| VULN-08 | Sair não limpava dados locais (aparelho compartilhado) | Corrigido (PR 16) |
| VULN-09 | Consulta à lista de clientes sem registro de auditoria | Corrigido (PR 16) |
| VULN-10 | Repositório **público**, `main` sem proteção e sem verificação automática antes do deploy | Parcial: CI + CodeQL + Dependabot (PR 17). Visibilidade e proteção de branch: decisão do proprietário (11) |
| VULN-12 | Cadastro do Supabase Auth ligado sem uso (qualquer um com a chave pública cria usuário "authenticated") | Pendente: desligar (11) |
| VULN-13 | "Enforce SSL" desligado no Supabase; cliente do app usa TLS sem verificar a cadeia de certificado | Pendente: ligar (11); verificação de CA é melhoria futura |
| VULN-14 | Funções SQL sem `search_path` fixo e funções de trigger executáveis por anon/authenticated (Security Advisor) | Corrigido (PR 17) |
| VULN-15 | Trilha de auditoria podia ser alterada/apagada pelo servidor | Corrigido (PR 17): somente-inclusão |
| VULN-16 | CSP com `'unsafe-inline'` em `script-src` | Aceito temporariamente (exige nonce + renderização dinâmica); reavaliar antes do lançamento comercial |
| VULN-17 | Exclusão de conta sem reautenticação (só digitar EXCLUIR) | Pendente: pedir código do WhatsApp quando a Twilio estiver ativa |
| VULN-18 | Sem limite de taxa em chat, eventos, importação e conferência; sem regra de firewall | Pendente: regras de rate limit no Firewall da Vercel (11) |

## BAIXO

| ID | Problema | Status |
|---|---|---|
| VULN-19 | Banco aceita conexão de qualquer IP (Vercel usa IPs dinâmicos) | Aceito: senha forte + SSL; restrição exige Vercel Secure Compute |
| VULN-20 | Redirect aberto em `?proximo=/\site.com` após login | Corrigido (PR 17) |
| VULN-21 | `SUPABASE_SERVICE_ROLE_KEY`/`SUPABASE_SECRET_KEY` presentes no servidor sem uso (menor privilégio) | Pendente: remover da Vercel se a integração permitir (11) |
| VULN-22 | Eventos de envio de código/tentativas sem limpeza periódica | Pendente: rotina de limpeza (13) |

## INFORMATIVO

- `npm audit`: 0 vulnerabilidades (06/12/2026).
- Histórico Git: nenhum segredo real (só valores de teste). Secret scanning + push protection do GitHub ativos.
- Prévias da Vercel protegidas por login (Standard Protection).
- Funções `has_permission`, `has_staff_role`, `claim_conversation`, `transfer_conversation` seguem executáveis por usuários autenticados do Supabase por desenho (usadas nas policies; checam permissão por dentro). Com VULN-12 resolvida, não há usuários autenticados no Supabase.
- Perfect Pay, OCR e Twilio ainda simulados: avaliar contratos reais antes de ligar (§11, §12, §15).
