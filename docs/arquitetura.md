# Arquitetura — estado na Fase A

## Camadas

| Camada | Pasta | Regra |
|---|---|---|
| Rotas e telas | `src/app` | Server Components por padrão; `"use client"` só onde há interação (abas, preferências, instalação, onboarding, favoritos). |
| Componentes | `src/components` | Reutilizáveis, sem acesso a dados externos. |
| Domínio | `src/domain` | Funções puras e testáveis: regras de modalidade, validação, formatação, planos, flags, estatística. |
| Adaptadores | `src/adapters` | Interfaces tipadas de integrações. Só existe a fonte `fixture-demo`. Mocks/reais nas fases seguintes. |
| Dados de demonstração | `src/fixtures` | Determinísticos (PRNG com semente fixa), sempre `demo: true`. |

## Decisões

1. **Sem framework de CSS.** Tokens em variáveis CSS (`globals.css`) espelhados em `design/tokens.ts` para testes de contraste e manifest. Menos dependências e controle total de acessibilidade.
2. **Tema e fonte sem "flash".** Script inline mínimo lê `localStorage` antes da pintura; sem escolha explícita, o tema segue `prefers-color-scheme`.
3. **Regras de sorteio como dados.** Cada modalidade declara segmentos (`numbers`, `columns`, `tickets`, `month`, `team`, `matches`). Renderização e validação derivam da mesma especificação, versionada por `rulesVersion`.
4. **Datas civis vs. instantes.** Datas de concurso são `AAAA-MM-DD` formatadas sem conversão de fuso; instantes (`fetchedAt`) são formatados em `America/Sao_Paulo`.
5. **Admin deny-by-default.** `src/proxy.ts` (convenção do Next 16, antigo middleware) responde 403 a `/admin/*` até existir sessão + papel validado no servidor.
6. **Service worker conservador.** Rede primeiro para páginas públicas, cache-first só para assets com hash; nunca cacheia `/api`, `/auth`, `/chat`, `/admin`, `/jogos/scanner`, `/assinatura`, `/perfil` nem requisições com `Authorization`. Versão em `SW_VERSION`; caches antigos são removidos na ativação.
7. **Feature flags fixas no código** (`domain/feature-flags.ts`), todas desligadas para o que depende de autorização. Migração para tabela `feature_flags` auditada na Fase D.

## Rotas

| Rota | Estado na Fase A |
|---|---|
| `/` | Home: resultados (11 modalidades), calendário, favoritos, atalho do scanner, convite de instalação |
| `/onboarding` | 3 telas puláveis |
| `/instalar` | Guia Android/iOS/webview, prompt nativo quando disponível |
| `/loterias/[modalidade]` | Abas Resultados (último, rateio, próximo, histórico), Estatísticas (janela Free 20), Gerador e Meus jogos (placeholders) |
| `/jogos`, `/jogos/novo`, `/jogos/scanner`, `/jogos/premios` | Estrutura, filtros e estados vazios; funcionalidade nas Fases B/C |
| `/analises` | Atalhos Free + prévias Plus rotuladas como exemplo fictício |
| `/bolao`, `/bolao/[id]` | Vitrine fictícia, horários, atendimento bloqueado por flag, sem checkout |
| `/chat/[id]` | Bloqueio "cadastro necessário" |
| `/perfil` | Plano, uso do mês (demo), tema, fonte, links |
| `/planos`, `/assinatura/status` | Preços e matriz do contrato; checkout desativado |
| `/privacidade` | Rascunho para revisão jurídica |
| `/offline` | Fallback do service worker |
| `/admin/[modulo]` | 403 via proxy |
