# 07 — Evidências de testes

Ambiente: container de desenvolvimento (Node 22, Postgres 16 local, PGlite, Chromium 1.65 do Playwright) e sondagens **não destrutivas** no site principal pelo navegador do proprietário. Nenhum dado real de cliente foi usado.

## Execuções (06/12/2026)

| Suite | Resultado |
|---|---|
| Unitários + segurança (memória e PGlite) | **356/356** |
| Unitários com Postgres 16 real (`TEST_POSTGRES_URL`) | **397/397** |
| E2E Playwright (320 px, Android Pixel 7, desktop 1440) | **291 passaram**, 81 pulados (evidências e cenários de banco que só rodam com variáveis próprias) |
| E2E segurança com `STAFF_MFA_REQUIRED=1` | **3/3** (sem violações sérias de acessibilidade) |
| `npm audit` | 0 vulnerabilidades |
| Typecheck e build de produção | ok |

Prova de eficácia: com as correções do PR 15 retiradas (`git stash`), **12 dos 13** testes de `seguranca.test.ts` falham; com elas, todos passam.

## Bateria obrigatória (§23)

| Requisito | Evidência | Resultado |
|---|---|---|
| Usuário A não acessa dados do B | `seguranca-equipe.test.ts` › "B não lê, não altera e não exclui jogos de A"; "B não abre a conversa de A nem seus anexos"; `persistencia.test.ts` (memória e Postgres) | APROVADO |
| Anônimo não acessa dados privados | idem › visitante recebe 401 em jogos, conta, dados, chat, notificações; `rls.test.ts` › anon não lê perfis/jogos/prêmios | APROVADO |
| Usuário comum não acessa funções administrativas | `seguranca-equipe.test.ts` › atendente/usuário comum recebem 403; e2e Fase D (403 em /admin) | APROVADO |
| Atendente não exporta a carteira | Não existe exportação de clientes; atendente recebe 403 em `usuarios` | APROVADO |
| Administrador não amplia privilégios indevidamente | › "ninguém altera o próprio papel; só o proprietário cria administradores"; "administrador não remove nem rebaixa o proprietário" | APROVADO |
| Credenciais privadas não aparecem no frontend | `seguranca.test.ts` › pacote do navegador sem credenciais e sem source maps; `content-guardrails.test.ts`; nomes das variáveis da Vercel sem `NEXT_PUBLIC_` secreta | APROVADO |
| Assinaturas não podem ser manipuladas | `seguranca.test.ts` › rotas de dev 404 em produção; site principal: `/api/dev/plano` → 404 (06/12) | APROVADO |
| Webhooks falsos não liberam acesso | › evento assinado com o segredo público → 503 e auditoria; site principal → 503 `not_configured` | APROVADO |
| Eventos duplicados não geram benefício | `persistencia.test.ts` (assinatura: duplicado, fora de ordem, mesmo id com conteúdo diferente) | APROVADO (contrato simulado; repetir com Perfect Pay real) |
| Limites de utilização não podem ser contornados | `persistencia.test.ts` (limite de 5 jogos com concorrência, cota do scanner atômica); `db-fase-c.test.ts` (trigger no banco) | APROVADO |
| Arquivos privados não são públicos | Anexos do chat só por rota autenticada (`private, no-store`, `nosniff`, CSP `default-src 'none'`); não há bucket público; comprovantes do scanner não são guardados | APROVADO |
| Uploads maliciosos rejeitados | Tipo real pelos bytes (JPG/PNG/WebP), limites de 5 MB (chat) e 8 MB (scanner) — `fase-c`/`fase-d` testes | APROVADO |
| Sessões revogadas deixam de funcionar | › "sessão encerrada (sair) deixa de funcionar"; "remover da equipe encerra na hora as sessões"; `persistencia.test.ts` (reuso de token revoga a família) | APROVADO |
| Tentativas excessivas de autenticação limitadas | › código errado limitado; autenticador: 5 erros/15 min; envio: 5/h por telefone, 20/h por IP | APROVADO |
| Logout impede recuperar dados locais | e2e `fase-b.spec.ts` › "Sair e apagar dados deste aparelho" e cache de páginas vazio | APROVADO |
| Conversas privadas inacessíveis a terceiros | › conversa de A para B = 404; fila sem conteúdo para atendente não responsável | APROVADO |
| APIs rejeitam operações não autorizadas | CSRF por Origin em todas as mutações; `requireUser`/`requireStaff` + 2º fator; 403/404 testados | APROVADO |
| Logs não expõem segredos | `seguranca.test.ts` › nenhum `console.*` em `src`; códigos e tokens só como HMAC; auditoria sem telefone e sem termo de busca | APROVADO |
| Backups podem ser restaurados | **Não executado**: restaurar exige projeto isolado no Supabase (custo) ou dump lógico fora da produção; o container não alcança o Supabase | **NÃO EXECUTADO** |
| Controles não prejudicam funções aprovadas | Regressão completa verde (unitários, Postgres real, e2e 3 tamanhos de tela) | APROVADO |

## Evidências visuais

Pasta do projeto `juntae/seguranca/evidencias/` (Android e desktop): `01-autenticador-obrigatorio`, `02-cadastro-chave`, `03-painel-liberado`. Usuários e chaves das imagens são fictícios do ambiente de teste.

## Sondagens no site principal (06/12/2026, sem alterar dados)

| Antes do PR 15 | Depois |
|---|---|
| `POST /api/dev/plano` → 400 (rota viva) | 404 |
| `POST /api/dev/webhook` → 400 (rota viva) | 404 |
| `GET /api/assinatura` → `checkoutMode: simulado` | `indisponivel` |
| `POST /api/assinatura/webhook` → 401 `invalid_signature` (aceitaria o segredo público) | 503 `not_configured` |
| `POST /api/auth/start` → devolvia o código (comportamento confirmado em 04/12) | 503 `otp_unavailable`, sem código |

## Não executados (e por quê)

- **Restauração de backup** — ver 10.
- **DAST automatizado (OWASP ZAP)** contra o site principal — não autorizado para produção; recomendado num ambiente de homologação dedicado.
- **Semgrep** — o registro de regras está bloqueado pela rede do ambiente; substituído por CodeQL no CI e revisão manual.
- **Teste com Perfect Pay, Twilio e OCR reais** — integrações ainda simuladas.
- **iPhone instalado (PWA)** — sem aparelho no ambiente.
