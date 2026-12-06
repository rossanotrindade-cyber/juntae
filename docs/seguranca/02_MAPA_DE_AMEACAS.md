# 02 — Mapa de ameaças (STRIDE)

## Fronteiras de confiança

```
[Navegador/PWA] ──HTTPS──> [Vercel: proxy + rotas Next.js] ──TLS──> [Supabase Postgres]
      │  cookie jt_session (HttpOnly)          │                       (RLS forçado; app usa usuário servidor)
      │  cookie jt_mfa (equipe, Strict)        ├──> API pública de resultados (somente leitura)
      │  IndexedDB: jogos Free                 ├──> Serviços de Web Push (Google/Apple/Mozilla)
      │  Cache Storage: páginas públicas       ├──> Twilio Verify (futuro: envio do código)
      ▼                                        └──< Perfect Pay webhook (futuro; hoje DESLIGADO)
[Vercel Cron] ──Bearer CRON_SECRET──> /api/cron/resultados
```

Fronteiras: (1) navegador ↔ servidor; (2) servidor ↔ banco; (3) servidor ↔ terceiros; (4) cliente comum ↔ equipe; (5) equipe ↔ proprietário; (6) aparelho compartilhado (usuário anterior ↔ seguinte).

## Superfícies de ataque

| Superfície | Entradas |
|---|---|
| Login | `/api/auth/start`, `verify`, `signup`, `recuperar`, `logout`, `me` |
| Conta (LGPD) | `/api/conta`, `/dados`, `/excluir`, `/numero` |
| Jogos | `/api/jogos`, `/[id]`, `/importar`, `/exportar`, `/conferir`, `/gerador`, `/scanner` (upload) |
| Chat | `/api/chat`, `/[id]`, `/acoes`, `/anexos` (upload), `/anexos/[aid]` |
| Admin | `/admin/*` (páginas), `/api/admin/[modulo]` (10 módulos), `/api/equipe/mfa` |
| Pagamento | `/api/assinatura`, `/checkout`, `/webhook` |
| Push | `/api/notificacoes`, `/aparelho` (URL do endpoint vinda do cliente), `/teste` |
| Agendado | `/api/cron/resultados` |
| Desenvolvimento | `/api/dev/*` (fechadas em produção desde o PR 15) |

## STRIDE

| Ameaça | Cenário | Controles | Situação |
|---|---|---|---|
| **S**poofing | Entrar na conta de outro só com o número | Código só pelo provedor real; em produção sem Twilio, login novo fechado (VULN-01) | Corrigido |
| S | Sequestro de número (SIM swap) para abrir o painel | 2º fator TOTP obrigatório para a equipe (VULN-05) | Corrigido |
| S | Webhook de pagamento forjado | Segredo próprio obrigatório; sem ele, webhook desligado (VULN-03) | Corrigido |
| **T**ampering | Usuário altera plano/limites pela API | Plano só por webhook verificado; rota de dev fechada (VULN-02); limites conferidos no servidor e no banco (trigger) | Corrigido |
| T | Alterar/apagar trilha de auditoria | Trigger somente-inclusão (VULN-15) | Corrigido |
| T | Mass assignment em jogos/configurações | Validação campo a campo (`validateGame`, `settingsStore.update`) | Verificado |
| **R**epudiation | Funcionário nega ter consultado clientes | Auditoria de consultas à lista de clientes, permissões, remoções, 2º fator (VULN-09) | Corrigido |
| **I**nformation disclosure | Usuário A lê dados do B | Toda consulta filtra pelo id da sessão; testes A×B (07) | Verificado |
| I | Atendente lê conversas que não assumiu | Fila mostra só nome/bolão/horário (VULN-07) | Corrigido |
| I | Descobrir quem é cliente (enumeração) | Respostas iguais na recuperação; limite na troca de número (VULN-06) | Corrigido |
| I | Aparelho compartilhado mostra dados anteriores | Sair limpa cache e oferece apagar jogos locais (VULN-08) | Corrigido |
| I | Exportação em massa da carteira | **Não existe** exportação de clientes; lista do admin limitada a 50, telefone mascarado | Verificado |
| I | Segredos no navegador | Nenhuma `NEXT_PUBLIC_*` secreta; teste de guarda de conteúdo | Verificado |
| **D**enial of service | Rajadas de pedidos de código, uploads grandes | Limites por telefone/IP, tamanho de corpo, cota de scanner; firewall da Vercel recomendado (11) | Parcial |
| D | Custo de SMS/WhatsApp abusado | 5 envios/h por telefone, 20/h por IP, intervalo de 60 s | Verificado |
| **E**levation of privilege | Admin rebaixa o proprietário / se promove | Proprietário intocável; ninguém altera o próprio papel; só o proprietário cria admin (VULN-04) | Corrigido |
| E | Ex-funcionário continua logado | Remoção encerra todas as sessões e o 2º fator | Corrigido |
| E | Usuário Supabase Auth via chave pública chama RPC | Funções checam permissão; desligar cadastro do Supabase Auth (11) | Pendente (config) |
| E | Comprometimento de conta de provedor (Vercel, Supabase, GitHub) | 2FA nas contas (Vercel já pede código) — confirmar todas (11) | Pendente (verificar) |

## Classificação

Gravidade = CVSS 3.1 (quando aplicável) ajustado pelo impacto no negócio (carteira de clientes, receita, reputação). Escala: CRÍTICO, ALTO, MÉDIO, BAIXO, INFORMATIVO. Lista completa em 04.
