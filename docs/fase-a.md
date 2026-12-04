# Fase A — entrega

**Escopo (superprompt §12):** criar repo, README, design tokens, fixtures e navegação PWA; validar UX original.
**Data:** 04/12/2026 · **Ambiente:** desenvolvimento, dados fictícios.

## O que foi feito

- Projeto Next.js 16 (App Router) + React 19 + TypeScript strict, sem dependências de UI de terceiros.
- **Design tokens** (Direção C): azul #1346A0, amarelo #FACC15, azul claro #60A5FA, fundo #F5F7FB, cartões #FFFFFF, texto #0F172A; Outfit + Inter; modo escuro (manual e automático); 4 tamanhos de fonte; alvos de toque ≥ 44 px; foco visível; link "pular para o conteúdo".
- **Marca:** ícone autoral "j." amarelo sobre azul (SVG → PNG 192/512/maskable/apple), assinatura "Tudo em um só lugar."
- **Fixtures fictícias** das 11 modalidades (30 concursos cada), determinísticas, com `demo: true`, cobrindo sorteio duplo (Dupla Sena), colunas (Super Sete), bilhetes (Federal), partidas (Loteca), mês (Dia de Sorte), time (Timemania), trevos (+Milionária), além dos estados **provisório** e **aguardando rateio**. Vitrine fictícia de Bolão sem preço de cota.
- **Navegação PWA:** barra inferior (Início, Jogos, Análises, Bolão, Perfil) no celular e lateral a partir de 1024 px; todas as rotas sugeridas no §6 existem; manifest, service worker versionado com fallback offline e regras de não-cache para áreas privadas; indicador de conexão.
- **Fluxos de UX:** onboarding de 3 telas pulável; convite de instalação pulável que não insiste; guia Android/iOS/webview com prompt nativo quando disponível (sem simular instalação); Home com resultados primeiro, calendário, favoritos, atalho de scanner e "atualizado em"; página da modalidade com abas acessíveis por teclado; planos com preços e periodicidade do contrato; prévias Plus rotuladas como exemplo fictício; estados explícitos de carregamento, vazio, offline, erro e atualização.
- **Guardrails:** feature flags desligadas para tudo que depende de autorização; `/admin/*` responde 403; teste que varre a UI contra termos proibidos (gastos, lucro, saldo, carteira, compra de cotas, promessa de ganho) e contra segredos em código cliente.

## Arquivos

Repositório criado do zero. Principais:

| Área | Arquivos |
|---|---|
| Config | `package.json`, `tsconfig.json`, `next.config.ts` (cabeçalhos de segurança, SW sem cache), `vitest.config.mts`, `playwright.config.ts`, `.env.example`, `.gitignore` |
| Design | `src/design/tokens.ts`, `src/app/globals.css` |
| Domínio | `src/domain/{modalities,draw,format,plans,feature-flags,navigation,stats}.ts` |
| Fixtures | `src/fixtures/{rng,contests,pools}.ts` |
| Adaptadores | `src/adapters/{types,results-fixture}.ts` |
| UI | `src/components/*` (AppShell, NavLinks, Brand, Icon, DemoBadge, StateView, DrawView, ContestCard, ContestBits, Tabs, Preferences, Favorites, PlusPreview, InstallGuide, InstallInvite, OnboardingGate, OfflineIndicator, ServiceWorkerRegister, PageHeader) |
| Rotas | `src/app/**/page.tsx` (18 rotas), `layout.tsx`, `manifest.ts`, `loading.tsx`, `error.tsx`, `not-found.tsx`, `src/proxy.ts` |
| PWA | `public/sw.js`, `public/icons/*`, `scripts/generate-icons.mjs` |
| Testes | `tests/unit/*.test.ts` (4 arquivos), `tests/e2e/*.spec.ts` (5 arquivos) |
| Docs | `README.md`, `docs/{fase-a,arquitetura,pendencias}.md` |

## Comandos de teste

```bash
npm install
npm run typecheck
npm test
npm run build
npm run test:e2e
```

## Evidências (execução em 04/12/2026)

| Verificação | Resultado |
|---|---|
| `npm run typecheck` | sem erros |
| `npm test` (Vitest) | **92/92** passando — regras das 11 modalidades, validade de todas as 330 fixtures, formatação dd/mm/aaaa, BRL e fuso de Brasília, contrato de planos e preços, navegação, flags, frequência/atraso, contraste WCAG AA dos tokens e das cores de modalidade, detecção de plataforma, guardrails de conteúdo e de segredos |
| `npm run build` | sucesso; 31 páginas geradas (11 modalidades e 3 bolões pré-renderizados) |
| `npm run test:e2e` (Playwright em 320 px, Pixel 7 e 1440 px) | **181 passando**, 65 pulados de propósito (screenshots só com `EVIDENCE=1`, teste offline só em 1 projeto, varredura escura não repetida no Pixel 7) |
| Cobertura e2e | onboarding pulável e exploração sem login; convite de instalação dispensável; 26 rotas com status 200, h1 e sem rolagem horizontal; navegação ativa; alvos ≥ 44 px; selo de dados fictícios; provisório e rateio pendente; abas por teclado; renderização específica (duplo, trevos, bilhetes, partidas, colunas); preços R$ 19,90 / R$ 119,90 / R$ 9,99 por mês; bolão sem checkout e chat bloqueado; 403 no admin; 404; tema escuro manual e do sistema; fonte ajustável; favoritos; manifest e ícones; SW versionado e sem cache HTTP; cabeçalhos de segurança; **offline** (página visitada abre do cache, rota nova cai no fallback); **axe WCAG 2.1 A/AA sem violações sérias ou críticas** em 9 telas, claro e escuro |
| Screenshots | 24 imagens (Pixel 7 e 1440 px, claro/escuro), geradas por `tests/e2e/evidence.spec.ts`; entregues fora do repositório |

## Pendências

- Cadastro, validação e salvamento de jogos, scanner, gerador e análises completas: Fases B e C (as telas existem com estados vazios explícitos).
- Regras oficiais de aposta e premiação a confirmar antes da Fase B (ver `docs/pendencias.md`).
- Testes em aparelhos reais (iOS Safari e Android Chrome); a Fase A usou emulação.
- Revisão humana da UX/identidade visual (o superprompt pede "validar UX original").

## Riscos

> O Juntaê é um app de **análises, estatísticas e organização**: não realiza, não intermedeia e não vende apostas. Os riscos abaixo são de terceiros (fonte de dados, fornecedores, plataformas), não do modelo do produto.


- **Fonte de resultados:** sem permissão documentada e mecanismo oficial, a Fase B fica restrita a fixtures. É o maior risco de cronograma.
- **Perfect Pay:** o Juntaê é um app de análises e estatísticas e não realiza apostas, mas os termos do fornecedor citam loterias/jogos. Por isso é preciso a autorização escrita descrevendo o produto como ele é; se ainda assim houver negativa, escolhemos outro meio de pagamento para a assinatura.
- **iOS:** instalação e push em PWA têm limitações de plataforma; o guia orienta, mas a experiência depende do Safari.
- **Next.js 16 + TypeScript 7** são versões recentes; build e testes passaram, mas convém fixar versões no CI.

## Próximo passo

**Fase B:** propor migrations Supabase (profiles, contests, draw_segments, prize_tiers, result_revisions, ingestion_runs, audit_log…) com RLS deny-by-default; auth com OTP em mock explícito e sessão persistente; motor de conferência por modalidade com fixtures (incluindo Teimosinha sem duplicar prêmios); testes de histórico e estados.
