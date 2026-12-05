# Fase E — banco real, hospedagem e gates

> O Juntaê é um app de **análises, estatísticas e organização**. Não realiza, não intermedeia e não vende apostas.

## Parte 1 (esta entrega): persistência no Supabase e deploy na Vercel

### O que mudou
- **Todos os serviços do servidor persistem no Postgres** quando há banco configurado: cadastro e sessões, equipe e auditoria, registro de jogos (limite do Free e backup do Plus), cota de leituras, assinaturas e webhooks, atendimento (conversas, mensagens, anexos, fila), bolões, configurações, notificações e métricas. Sem banco, o app continua em memória (desenvolvimento local e testes).
- **Uma lógica, dois armazenamentos.** As regras ficam num único lugar; cada serviço tem um repositório em memória e outro em Postgres com o mesmo contrato.
- **Atomicidade entre instâncias** (essencial em serverless): tentativas de código e uso único de ticket com `UPDATE/DELETE … RETURNING`; limite de jogos com trava no perfil (`FOR UPDATE`); cota pela função `reserve_scan`; webhook com trava por assinatura (`pg_advisory_xact_lock`) e id único; assumir conversa com `FOR UPDATE` na conversa.
- **Migrations automáticas**: `npm run build` roda `scripts/migrate.mjs` antes do `next build`. Cada arquivo roda uma vez, numa transação, com trava contra deploys simultâneos. Sem banco, o passo é pulado.
- **Nova migration** `20261204000400_fase_e_auth_servidor.sql`: tabelas de autenticação própria (só servidor, RLS forçado sem policies), `game_records`, `app_settings`, `push_prefs`, `analytics_firsts`, colunas de atendimento, anexos em `bytea`, seed das modalidades e da vitrine de bolões fictícia.
- **Segredo estável**: sem `AUTH_SECRET`, o segredo de HMAC é derivado do `SUPABASE_JWT_SECRET` (definido pela integração), igual em todas as instâncias.
- **Site publicado mais seguro**: a auto-atribuição de papel (`/api/dev/equipe`) fica desligada quando há banco; o primeiro admin vem de `BOOTSTRAP_ADMIN_PHONES`.
- **Guarda contra Promise esquecida**: fora de produção, uma resposta JSON com Promise sem `await` falha alto.

### Comandos de teste
```bash
npm run typecheck
npm test                                                   # 281 testes (memória + PGlite)
TEST_POSTGRES_URL=postgres://postgres@localhost:54329/postgres npm test   # 308 testes, inclui Postgres 16 real
npm run build && PW_CHROMIUM_PATH=/opt/pw-browsers/chromium npm run test:e2e              # e2e em memória
POSTGRES_URL=postgres://postgres@localhost:54329/juntae_e2e npm run test:e2e             # e2e com Postgres
```

### Evidências
- Suíte de contrato `tests/unit/persistencia.test.ts`: 27 cenários × 3 armazenamentos (memória, PGlite, Postgres 16), incluindo concorrência real: 12 inclusões paralelas do Free resultam em 5; 8 reservas paralelas de leitura respeitam o limite; o mesmo webhook entregue 5 vezes em paralelo é aplicado uma vez; 3 atendentes disputando a mesma conversa geram um único vencedor; 12 tentativas paralelas de código errado não escapam do limite.
- E2E completo (267 cenários × 3 tamanhos de tela) passou em memória **e** com Postgres real; o banco terminou com perfis, sessões, jogos, conversas, leituras, webhooks e eventos gravados.
- Migrations aplicadas em Postgres 16 limpo e reaplicação sem efeito (idempotente).

### Pendências
- Validar no site publicado (Vercel) após o merge: cadastro, sessão em várias instâncias, admin.
- Definir `BOOTSTRAP_ADMIN_PHONES` na Vercel (proprietário) para ter o primeiro admin.
- `AUTH_SECRET` e `BILLING_WEBHOOK_SECRET` próprios antes de produção.
- Anexos do atendimento em `bytea`: migrar para Storage privado com URL assinada quando houver volume.
- As variáveis do banco existem só no ambiente Production da Vercel: pré-visualizações de branch rodam em memória (não tocam o banco); migrations são aplicadas no deploy de `main`.
- Atendimento ainda por polling (3 s).

### Riscos
- Conexão do build com o banco: se falhar, o deploy para (preferível a publicar código com esquema desatualizado).
- Repositório público: nenhum segredo está no código, mas revisar a visibilidade.

## Parte 2 — conta do titular (sem gates externos)
Ver [conta.md](conta.md): exportar, corrigir, consentimento e excluir (LGPD); aparelhos conectados; troca de número; recuperação de acesso com aprovação da equipe. Migration `20261204000500_fase_e_conta.sql`. Evidências em `/mnt/project-files/juntae/fase-e/`.

## Parte 3 — avisos no aparelho e cabeçalhos de segurança
Ver [push.md](push.md) e [seguranca.md](seguranca.md): Web Push real com chaves VAPID próprias (geradas no admin, coladas na Vercel pelo proprietário), aviso de teste para homologação, CSP e HSTS.

## Parte 4 — prontidão do ambiente
Admin > Configurações ganhou o quadro "Prontidão do ambiente" (`src/server/admin/readiness.ts`): banco, segredo de login, primeiro admin, Web Push, modo do site e webhook de assinatura, cada um com situação (pronto, atenção, pendente) e quem resolve. Nenhum valor é enviado ao navegador, nem mascarado (teste unitário confere). Quando o segredo de login não é próprio, o quadro oferece gerar um `AUTH_SECRET` no navegador (48 bytes aleatórios, nada passa pelo servidor). `NEXT_PUBLIC_APP_ENV=production` só depois da Twilio: sem isso o código de verificação precisa aparecer na tela para alguém conseguir entrar.

## Parte 5 — resultados reais (informação pública da Caixa)
Decisão do proprietário (05/12/2026): usar só a informação pública do portal de loterias da Caixa, sem login, chave nem pedido de autorização. Detalhes de operação em [operacao.md](operacao.md#resultados-reais).
- Fonte: a Caixa bloqueia servidores de nuvem (HTTP 403), então os resultados vêm da loteriascaixa-api, API pública que republica os dados oficiais (`src/server/results/espelho.ts`), convertidos para o formato da Caixa (`caixa.ts`), com tempo limite, novas tentativas espaçadas e poucas requisições por execução. Tudo passa por `normalize()` + validação do sorteio; o que não bater é rejeitado e registrado.
- Guardado nas tabelas já existentes (`contests`, `draw_segments`, `prize_tiers`, `ingestion_runs`); sem migration nova. Um resultado nunca regride (rateio publicado não volta a pendente) e números diferentes de um concurso já guardado **não** sobrescrevem: viram conflito para a equipe.
- Busca automática depois dos sorteios (21h30, 22h30, 23h30, 8h e 12h de Brasília) (Vercel Cron, `/api/cron/resultados`) e botão "Buscar resultados agora" em Admin > Resultados. Aviso de resultado só para o concurso mais recente que acabou de ter rateio.
- Se a fonte falhar, as telas mostram o último resultado guardado; sem nenhum resultado real, a modalidade usa a base fictícia, sempre marcada como fictícia.
- Evidências: suíte "resultados reais" em `tests/unit/persistencia.test.ts` (memória, PGlite e Postgres 16) com amostra real capturada em 05/12/2026 (`src/server/results/amostra-caixa-2026-12-05.json`).

## Próximas partes (dependem de gates externos)
Ver [lancamento.md](lancamento.md): Perfect Pay (assinatura real), Twilio Verify (código por WhatsApp), OCR real, revisão jurídica e domínio.
