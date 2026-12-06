# 11 — Configurações externas pendentes

"Quem": **Claude** faz no navegador do proprietário; **Rossano** só para login, código do autenticador, segredos, termos ou pagamento.

| # | Onde | O que | Por quê | Custo | Quem | Situação |
|---|---|---|---|---|---|---|
| 1 | Supabase › Authentication › Sign In / Providers | Desligar "Allow new users to sign up" | O app não usa o Supabase Auth (VULN-12) | — | Claude | Pendente (aguarda OK) |
| 2 | Supabase › Database › Settings › SSL | Ligar "Enforce SSL on incoming connections" | Recusa conexão sem criptografia (VULN-13). O app já usa SSL | — | Claude | Pendente (aguarda OK) |
| 3 | Supabase › Backups | Teste de restauração em projeto novo | VULN-11 | Cobrança proporcional do projeto temporário (centavos a poucos dólares) | Claude + OK do Rossano | Pendente |
| 4 | GitHub › Settings | Tornar o repositório **privado** | Código e lógica de segurança deixam de ser públicos (VULN-10) | — | Rossano (confirma) | Decisão |
| 5 | GitHub › Branches | Proteger `main`: exigir PR e o check "Segurança e testes" | Nada vai para produção sem testes (VULN-10) | Grátis se público; **privado exige GitHub Pro (US$ 4/mês)** | Claude | Decisão (depende do item 4) |
| 6 | GitHub › Settings › Security | Ligar Dependabot security updates e alerts | Atualizações automáticas de segurança | — | Claude | Pendente |
| 7 | Vercel › Firewall | Regras de limite por IP para `/api/auth/*`, `/api/chat/*`, `/api/eventos` e `/api/scanner` | Abuso automatizado e custos (VULN-18) | Incluído no Pro (regras básicas) | Claude | Pendente |
| 8 | Vercel › Settings › Environment Variables | Remover `SUPABASE_SERVICE_ROLE_KEY` e `SUPABASE_SECRET_KEY` se a integração permitir | Menor privilégio (VULN-21) | — | Claude | Pendente |
| 9 | Vercel / Supabase / GitHub | Confirmar 2FA em todas as contas com acesso; guardar códigos de recuperação offline | Contas de provedor são a chave do cofre | — | Rossano | Verificar |
| 10 | Vercel › Settings › Alerts / Usage | Alerta de gasto e de uso anormal de funções | Abuso de custos | — | Claude | Pendente |
| 11 | Twilio | Envio real do código (outra frente). Ao ligar: `OTP_PROVIDER=twilio-verify` | Reabre o login novo no site principal | Por mensagem | Outra thread | Em andamento |
| 12 | Perfect Pay | Confirmar mecanismo oficial de autenticidade do webhook antes de ligar; só então `BILLING_WEBHOOK_SECRET` | §11: não inventar assinatura que o fornecedor não oferece | — | Rossano | Futuro |
| 13 | Política de privacidade | Encarregado (DPO), operadores, transferência internacional, prazos de retenção | LGPD (08) | Jurídico | Rossano | Futuro |
| 14 | Proprietário | Cadastrar o app autenticador ao abrir o Admin | 2º fator obrigatório (PR 16) | — | Rossano | Ao abrir o Admin |

## Já verificado e ativo

- Vercel: prévias protegidas por login (Standard Protection); HTTPS/HSTS; nenhuma variável `NEXT_PUBLIC_` secreta.
- GitHub: secret scanning e push protection ligados.
- Supabase: backups diários; Security Advisor sem erros (13 avisos tratados ou justificados em 04).
- App: `AUTH_SECRET` e `CRON_SECRET` próprios; Web Push com VAPID.

## Alertas efetivamente ativos

Nenhum alerta automático para o proprietário está configurado ainda (itens 6, 7, 10). A auditoria no Admin é consultada manualmente.
