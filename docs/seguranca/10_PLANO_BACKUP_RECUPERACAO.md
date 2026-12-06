# 10 — Backup e recuperação

## Situação verificada (06/12/2026, painel do Supabase)

- **Backups diários automáticos** (tipo físico), feitos por volta da meia-noite da região. Vistos: 04/12 e 05/12/2026. Retenção conforme o plano contratado (Pro: 7 dias).
- Criptografia em repouso e acesso: gerenciados pelo Supabase (AES-256); acesso ao painel restrito à conta do proprietário.
- **Point in Time Recovery**: não contratado (add-on pago).
- Storage do Supabase: não usado pelo app (anexos ficam no banco), então o backup do banco cobre os dados.
- Dados no aparelho (jogos Free): não têm backup no servidor por desenho; o titular pode exportar.
- **Nenhum teste de restauração foi feito** → pelo protocolo, proteção **não comprovada** (VULN-11).

## Objetivos propostos

| | Proposta | Observação |
|---|---|---|
| RPO (perda máxima) | 24 h | Backup diário. Para 2 min, contratar PITR |
| RTO (tempo para voltar) | 4 h | Restauração + troca de variáveis + publicação |
| Frequência | Diária (automática) + lógica semanal fora do Supabase | Lógica semanal = cópia segregada |
| Retenção | 7 dias (Supabase) + 4 semanais segregadas | |

## Procedimento de restauração (sem tocar na produção)

1. Supabase › Database › Backups › **Restore to new project** (cria projeto separado; cobra pelo tempo ligado).
2. No projeto novo, conferir contagem de linhas de `profiles`, `game_records`, `subscriptions`, `audit_log` contra a produção.
3. Opcional: apontar uma prévia da Vercel para o projeto novo e abrir o app.
4. Registrar data, duração (RTO medido) e resultado em 07; apagar o projeto de teste.

Alternativa sem custo de projeto: `pg_dump` lógico (conexão direta) executado no computador do proprietário e restaurado num Postgres local; o container de trabalho não alcança o Supabase.

## Cópia segregada (recomendada)

Rotina semanal com `pg_dump --format=custom` para um armazenamento fora do Supabase (ex.: Google Drive do proprietário, cifrado). Exige decisão sobre onde guardar e quem acessa (dados pessoais!).

## Reversão de alterações de código

Cada mudança entra por PR. Para voltar: reverter o merge no GitHub (ou "Promote" de um deploy anterior na Vercel, que é instantâneo). Migrations deste trabalho só acrescentam; reverter o código não exige reverter o banco.

## Plano de recuperação de desastre

| Cenário | Resposta |
|---|---|
| Dados apagados/corrompidos | Restaurar backup em projeto novo, validar, trocar `POSTGRES_*` na Vercel para ele |
| Projeto Supabase perdido | Novo projeto + restauração da cópia segregada + migrations (`npm run db:migrate`) |
| Vercel fora | Aguardar; código é portátil (Next.js) para outro provedor |
| Conta do proprietário perdida | Recuperação junto a cada fornecedor (manter códigos de recuperação do 2FA guardados offline) |
