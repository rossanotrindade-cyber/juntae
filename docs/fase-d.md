# Fase D — entrega

**Escopo (superprompt §12):** administração, chat mock, métricas, web push; assinatura mock e reconciliação.
**Data:** 04/12/2026 · **Ambiente:** desenvolvimento, dados fictícios, integrações em mock.

> O Juntaê é um app de **análises, estatísticas e organização**: não realiza, não intermedeia e não vende apostas.

## O que foi feito

- **Administração com os 10 módulos** (`/admin/[modulo]`): dashboard, usuários, assinaturas, funil, Bolão do Dia, central de atendimento, monitoramento dos resultados, custos operacionais, configurações gerais e permissões da equipe. Papéis admin, supervisor, atendente e operador de resultados com mínimo privilégio; 403 no servidor sem papel; ações auditadas.
- **Atendimento simulado** (`/chat/[bolão]`, `/chat/conversa/[id]`): cadastro obrigatório, fila única, assumir atômico, resposta, anexos privados validados, transferência registrada, encerramento, horários de Brasília com previsão fora do horário.
- **Bolão do Dia administrado:** criar, editar, publicar e despublicar; rascunho não aparece ao público; textos com preço de cota ou promessa de ganho são recusados.
- **Assinatura simulada e reconciliação:** checkout ligado à conta, provedor simulado, webhook assinado e idempotente, conferência de produto/valor/moeda, eventos fora de ordem, cancelamento até o fim do período, reembolso/chargeback com revisão. Retorno do checkout nunca ativa o Plus.
- **Notificações de resultado:** opt-in por modalidade, sem duplicatas, entrega simulada; service worker pronto para push (`juntae-sw-v3`).
- **Métricas:** eventos minimizados, funil com denominador e período, usuários ativos.
- **Configurações:** flags de gate travadas; notificações e chat ajustáveis; horários e textos editáveis e auditados.
- **Banco** (`supabase/migrations/20261204000300_fase_d_operacao.sql`): checkouts, subscriptions, webhook_events, role_permissions + `has_permission`, pools, operating_hours, conversations, messages, attachments, queue_events, `claim_conversation`, `transfer_conversation`, push_subscriptions, notifications_sent, analytics_events, operational_costs, feature_flags (com trava). RLS habilitado e forçado em todas.

Detalhes de funcionamento em [operacao.md](operacao.md).

## Comandos de teste

```bash
npm install
npm run typecheck
npm test                 # 249 testes, inclui as migrações no PGlite
npm run build
npm run test:e2e
EVIDENCE=1 npm run test:e2e -- tests/e2e/evidence-d.spec.ts --project=android --project=desktop-1440 --workers=1
```

## Evidências (execução em 04/12/2026)

- Vitest: 12 arquivos, **249 testes passando** (novos: `tests/unit/fase-d.test.ts` com 19 e `tests/unit/db-fase-d.test.ts` com 12).
- Playwright: suíte completa passando em 320 px, Pixel 7 e 1440 px. Novos em `tests/e2e/fase-d.spec.ts`: admin 403 sem papel e por módulo, 10 módulos com axe; chat com cadastro obrigatório, fila dupla com um vencedor, resposta, anexo privado, tipo falso recusado, transferência e encerramento; assinatura (retorno não libera, assinatura inválida 401, aprovação, duplicado, cancelamento, reembolso); notificações sem duplicar e funil sem dados pessoais.
- Screenshots (Android e desktop): pasta `fase-d/` do projeto.

## Pendências

- Perfect Pay real: autorização escrita descrevendo o produto (inclusive o atendimento do Bolão), documentação oficial de campos/autenticação/eventos e mapeamento para o contrato interno.
- Web Push real (VAPID) e validação em iOS Safari e Android Chrome.
- Persistência real no Supabase (estado ainda em memória do processo) e Realtime no chat.
- Revisão jurídica antes de ligar `bolaoCommercial` (atendimento real).
- Custos reais por contrato (hoje valores unitários fictícios).

## Riscos

- Estado em memória: reiniciar o servidor apaga contas, conversas e assinaturas de teste.
- Chat por consulta periódica (3 s) não escala; Realtime resolve na Fase E.
- Contrato de webhook mock pode exigir ajustes quando a documentação real for liberada.

## Próximo passo

Fase E: integrações reais somente após os gates, homologação, acessibilidade, segurança, custos e checklist de lançamento.
