# 13 — Rotina de segurança contínua

## Automático (já configurado no repositório)

- **A cada PR e push na main:** `npm audit --audit-level=high`, typecheck, testes (incluindo `seguranca*.test.ts`), SBOM e CodeQL (`.github/workflows/seguranca.yml`).
- **Toda segunda-feira:** a mesma verificação roda sozinha (detecta vulnerabilidade nova em dependência antiga).
- **Dependabot:** PRs semanais de atualização (npm) e mensais (actions).
- **GitHub secret scanning + push protection:** bloqueiam chave vazada no commit.

## Diária (2 min)

- Conferir e-mails de alerta da Vercel, Supabase e GitHub.
- Admin › Configurações › Prontidão do ambiente: nada vermelho.

## Semanal (15 min)

- Admin › Permissões › Auditoria: concessões, remoções, `mfa.failed` repetido, `admin.users_viewed` fora do normal.
- Revisar e aprovar PRs do Dependabot (CI verde antes).
- Vercel › Firewall/Logs: picos em `/api/auth/*` ou erros 5xx.

## Mensal (1 h)

- Revisar a equipe: cada pessoa ainda precisa do papel? Remover quem saiu.
- Conferir 2FA nas contas de fornecedores.
- Custos (Vercel, Supabase, Twilio) contra o esperado.
- Limpeza: eventos de envio de código e tentativas com mais de 30 dias (VULN-22).

## Trimestral (meio dia)

- **Teste de restauração de backup** (10) e registro do RTO medido.
- Reexecutar a bateria §23 (07) e o Security Advisor do Supabase.
- Rotacionar `CRON_SECRET`; avaliar rotação de `AUTH_SECRET` (derruba todas as sessões — combinar).
- Revisar fornecedores novos (DPA, retenção, uso para treinamento).

## A cada funcionalidade nova

- Atualizar 02 (ameaças), 03 (dados) e 06 (permissões).
- Teste automatizado de autorização (usuário A × B, papel sem permissão).
- Nenhuma variável secreta com prefixo `NEXT_PUBLIC_`.
- Mudança de alto risco (login, pagamento, admin, exportação): revisão por especialista humano antes de publicar.

## Revisão independente

Recomendada antes da publicação comercial inicial e após mudanças de alto risco: pentest autorizado em ambiente de homologação dedicado (com OWASP ZAP/DAST) por profissional humano.
