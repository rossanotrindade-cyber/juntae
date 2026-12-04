# Juntaê

> **Tudo em um só lugar.** PWA brasileiro, mobile-first, de **análises, estatísticas e organização** de resultados de loterias: resultados, comprovantes e jogos do usuário, com análises históricas descritivas e atendimento humano para o Bolão do Dia. Uso exclusivo para maiores de 18 anos.

⚠️ **Ambiente de desenvolvimento.** Todos os concursos, números, datas e valores exibidos são **fictícios** e rotulados como tal. O Juntaê não é a Caixa, não realiza nem intermedeia apostas, não vende cotas e não promete ganhos.

## Status

| Fase | Escopo | Situação |
|---|---|---|
| **A** | Repositório, README, design tokens, fixtures fictícias, navegação PWA | ✅ Entregue — ver [docs/fase-a.md](docs/fase-a.md) |
| **B** | Auth/ciclo de vida, dados públicos, regras e conferência por modalidade | ✅ Entregue — ver [docs/fase-b.md](docs/fase-b.md) |
| **C** | Jogos local/Plus, OCR mock e cota, estatísticas e geradores, exportação/backup | ✅ Entregue — ver [docs/fase-c.md](docs/fase-c.md) |
| **D** | Administração, chat mock, métricas, web push, assinatura mock e reconciliação | ✅ Entregue — ver [docs/fase-d.md](docs/fase-d.md) |
| **E** | Banco real (Supabase) e hospedagem (Vercel) ✅; integrações externas após gates | 🟡 Em andamento — ver [docs/fase-e.md](docs/fase-e.md) e [docs/lancamento.md](docs/lancamento.md) |

## Stack

- **Next.js 16 (App Router) + React 19 + TypeScript** (strict)
- CSS próprio com design tokens em variáveis CSS (sem framework de UI), fontes Outfit (títulos) e Inter (interface) via `next/font`
- PWA: `app/manifest.ts`, ícones próprios 192/512/maskable, service worker versionado em `public/sw.js`
- Testes: **Vitest** (unitários) e **Playwright + axe-core** (e2e, acessibilidade, PWA)
- Supabase (Postgres): projeto `juntae-dev`; migrations aplicadas automaticamente no build; sem banco configurado, o app roda em memória
- Vercel: deploy de `main` (preview de branches), variáveis do banco sincronizadas pela integração Supabase

## Como rodar

Requer Node.js ≥ 20.9.

```bash
npm install
cp .env.example .env.local   # opcional na Fase A: nenhuma credencial é necessária
npm run dev                  # http://localhost:3000
```

### Testes

```bash
npm run typecheck            # TypeScript sem emitir
npm test                     # Vitest: regras, persistência (memória + PGlite), guardrails
TEST_POSTGRES_URL=postgres://... npm test   # inclui a suíte de persistência num Postgres real
npm run build                # build de produção
npm run test:e2e             # Playwright (sobe `next start` na porta 3100; rode após o build)
EVIDENCE=1 npm run test:e2e -- tests/e2e/evidence.spec.ts --project=android --project=desktop-1440   # screenshots em docs/evidencias/
```

Se o Chromium do Playwright não estiver instalado na versão do projeto, rode `npx playwright install chromium` ou aponte para um binário existente com `PW_CHROMIUM_PATH=/caminho/do/chromium`.

## Estrutura

```
src/
  app/                 rotas (App Router), layout, manifest, estados globais (loading/error/not-found)
  components/          componentes reutilizáveis (shell, navegação, resultados, estados, PWA, preferências)
  design/tokens.ts     tokens de marca, cor, tipografia, layout + cálculo de contraste WCAG
  domain/              regras puras: modalidades, validação de sorteio, formatação BRL/datas, planos, flags, navegação, estatística
  fixtures/            dados FICTÍCIOS determinísticos (11 modalidades × 30 concursos, bolões de vitrine)
  adapters/            contratos tipados de integrações (resultados, OCR, OTP, push, pagamentos) + fonte de fixtures
  lib/                 utilitários de navegador (storage tolerante a falhas, detecção de instalação)
  server/              código só de servidor: autenticação (mock), utilitários HTTP
  proxy.ts             deny-by-default em /admin (403 até existir auth com papéis)
supabase/              migrations (RLS deny-by-default) e shim para testes locais
public/                ícones e service worker
tests/unit, tests/e2e  testes
docs/                  relatório de fase, arquitetura, pendências e riscos
scripts/               geração dos ícones a partir do SVG autoral
```

## Princípios (do superprompt)

- Sem carteira, apostas diretas, pagamento de cotas, controle de gastos, lucro ou saldo. Apenas histórico de premiações.
- Estatísticas são descritivas: frequência e atraso **não** preveem resultados.
- Limites de plano serão aplicados **no servidor**; a interface não é a única barreira.
- Nenhuma credencial inventada; integrações dependentes de autorização ficam desligadas por feature flag e em mock.
- Interface autoral: não reproduz marcas, telas ou ativos de concorrentes nem da Caixa.

## Documentação

- [docs/fase-a.md](docs/fase-a.md) — entrega da Fase A: arquivos, comandos, evidências, pendências, riscos e próximo passo
- [docs/arquitetura.md](docs/arquitetura.md) — decisões de arquitetura e mapa de rotas
- [docs/fase-b.md](docs/fase-b.md) — entrega da Fase B
- [docs/fase-c.md](docs/fase-c.md) — entrega da Fase C
- [docs/fase-d.md](docs/fase-d.md) — entrega da Fase D
- [docs/fase-e.md](docs/fase-e.md) — Fase E: banco real, hospedagem e gates
- [docs/lancamento.md](docs/lancamento.md) — checklist de lançamento e homologação
- [docs/operacao.md](docs/operacao.md) — equipe, atendimento, assinatura, notificações e métricas
- [docs/estatisticas.md](docs/estatisticas.md) — definições das estatísticas e do gerador
- [docs/auth.md](docs/auth.md) — cadastro, sessão e recuperação de acesso
- [docs/regras-modalidades.md](docs/regras-modalidades.md) — regras de conferência e status de verificação
- [docs/pendencias.md](docs/pendencias.md) — gates externos e itens a confirmar
