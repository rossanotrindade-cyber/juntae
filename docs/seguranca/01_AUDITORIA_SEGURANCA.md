# 01 — Auditoria de segurança do Juntaê

**Protocolo:** Master Security Protocol V1.0 · **Referências:** OWASP ASVS 5.0 (nível 2; nível 3 em autenticação, admin e pagamentos), OWASP Top 10 (2025), OWASP API Security Top 10 (2023), WSTG, LGPD/ANPD.
**Data:** 06/12/2026 · **Executada por:** Claude (auditoria assistida por IA). **Não substitui** revisão independente por especialista humano (ver 13).
**Versão inicial auditada:** `480be6f` (main antes das correções). **Plano de reversão:** cada correção entrou num PR separado; reverter o merge do PR restaura o estado anterior. Migrations só **acrescentam** (nenhum dado apagado).

## Síntese executiva (para o proprietário)

O Juntaê tinha **três falhas graves** que deixavam qualquer pessoa entrar em qualquer conta (inclusive a do administrador) só sabendo o número de telefone, virar assinante Plus sem pagar e forjar avisos de pagamento. **As três foram corrigidas, publicadas e conferidas no site em 06/12/2026.** Não encontramos sinal de que alguém as tenha usado (2 contas, nenhuma Plus, nenhuma mudança de equipe estranha).

Depois disso, o painel administrativo ganhou **segundo fator obrigatório** (app autenticador), a conta de **proprietário ficou protegida** e quem sai da equipe **perde o acesso na hora**. Também fechamos vazamentos menores (atendente lendo conversa sem assumir, aparelho compartilhado, descoberta de clientes pela troca de número) e travamos o banco e a trilha de auditoria.

**Resultado da homologação: NÃO HOMOLOGADO** — não há falha crítica ou alta de código conhecida em aberto, mas faltam provas essenciais: teste de restauração de backup, algumas configurações externas (Supabase, GitHub) e o envio real do código por WhatsApp. Detalhes em 12.

## Escopo e método

| Área | O que foi feito |
|---|---|
| Código | Leitura de todo o backend (`src/server`, 41 rotas em `src/app/api`), proxy, páginas do admin, service worker, armazenamento local. |
| Banco | 7 migrations, RLS, grants, funções `SECURITY DEFINER`, triggers; Security Advisor do Supabase. |
| Segredos | Varredura do código e de **todo o histórico Git** por padrões de chaves (Supabase, GitHub, AWS, Twilio, chaves privadas, URLs com senha). Nomes de variáveis na Vercel (sem valores). |
| Dependências | `npm audit` (0 vulnerabilidades em 06/12/2026), inventário SBOM no CI. |
| SAST | Revisão manual dirigida (injeção, XSS, SSRF, redirect, path traversal, comandos). Semgrep não pôde baixar regras (rede bloqueada); CodeQL configurado no CI (PR 17). |
| DAST | Sondagens **não destrutivas** no site principal pelo navegador do proprietário (rotas de dev, webhook, login), antes e depois das correções. Nenhum dado real usado em testes. |
| Infra | Vercel (proteção de prévias, variáveis), Supabase (Auth, SSL, rede, backups, advisor), GitHub (visibilidade, proteção de branch, secret scanning). |

## Arquitetura resumida

- **Next.js 16** (App Router) na **Vercel** (equipe Pro), site principal `juntae-six.vercel.app`; prévias protegidas por login da Vercel.
- **Autenticação própria** por WhatsApp (OTP de 6 dígitos, HMAC, uso único, 5 tentativas, limites por telefone/IP), sessão opaca em cookie HttpOnly com rotação diária e detecção de reuso. Supabase Auth **não** é usado.
- **Postgres no Supabase** acessado só pelo servidor (usuário com bypass de RLS). RLS ligado e forçado em todas as tabelas como defesa em profundidade.
- **Integrações:** resultados de loteria por API pública; Web Push (VAPID); Perfect Pay, OCR e Twilio ainda simulados (Twilio em outra frente de trabalho).

## Documentos

02 Mapa de ameaças · 03 Inventário de dados · 04 Vulnerabilidades · 05 Correções · 06 Matriz de permissões · 07 Evidências de testes · 08 Checklist LGPD · 09 Resposta a incidentes · 10 Backup e recuperação · 11 Configurações externas pendentes · 12 Relatório final · 13 Rotina contínua.
