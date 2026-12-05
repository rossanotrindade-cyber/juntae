# Operação — equipe, atendimento, assinatura, notificações e métricas

> O Juntaê é um app de **análises, estatísticas e organização**. Não realiza, não intermedeia e não vende apostas; o atendimento do Bolão do Dia tira dúvidas e nenhuma cota é vendida pelo app.

## Equipe e permissões

| Papel | Módulos do admin |
|---|---|
| Administrador | Todos os 10 |
| Supervisor | Dashboard, Usuários (só leitura), Funil, Bolão do Dia, Central de atendimento (vê e transfere todas as conversas) |
| Atendente | Central de atendimento (fila aguardando e conversas atribuídas) |
| Operador de resultados | Monitoramento dos resultados (reprocessar e notificar) |

- Checagem no servidor em três camadas: `src/proxy.ts` (sessão + papel do módulo, 403 antes de renderizar), página (`staffPageGuard`) e cada ação em `/api/admin/[modulo]` (`requireStaff` + permissão da ação).
- Toda ação administrativa vai para a trilha de auditoria (quem, o quê, alvo). Telefones mascarados; nenhum número de jogo.
- Desenvolvimento: `POST /api/dev/equipe {role}` concede um papel a si mesmo (404 em produção).

## Atendimento (simulado)

- Só cadastro verificado abre conversa (`/chat/[bolão]`). Estados: aguardando → em atendimento → encerrado.
- Assumir é atômico: um único vencedor (memória: operação síncrona; banco: `claim_conversation` com `UPDATE … WHERE state = 'aguardando'`).
- Transferência só pelo responsável ou supervisor, para atendente ativo, sempre registrada (`queue_events`).
- Anexos: JPG/PNG/WebP até 5 MB, tipo real pelos bytes, entregues só aos participantes com `no-store` e CSP restritiva.
- Mensagens são texto puro (sem HTML). Fora do horário (Brasília), a conversa entra na fila com aviso de previsão, sem prometer prazo.
- Modo: real só com a flag `bolaoCommercial` (gate jurídico). Fora de produção, modo **simulado**; em produção sem a flag, desligado. Atualização por consulta a cada 3 s (Realtime na Fase E).

## Assinatura Plus (simulada)

- Checkout iniciado por conta autenticada (`/api/assinatura/checkout`). Em dev abre o **provedor simulado** (`/assinatura/checkout-simulado`), sem dados de cartão.
- O Plus só muda por webhook verificado (`/api/assinatura/webhook`): HMAC-SHA256 do corpo (`x-juntae-signature`, segredo `BILLING_WEBHOOK_SECRET`), id externo único (duplicado não reaplica; mesmo id com conteúdo diferente é recusado), produto/valor/moeda conferidos com o checkout.
- Eventos: aprovado, renovado, cancelado (mantém até o fim do período), falha (pagamento pendente), reembolso e chargeback (terminais, encerram na hora e marcam revisão). Evento mais antigo que o último aplicado é ignorado.
- Reconciliação (admin → Assinaturas) expira períodos vencidos e realinha o plano.
- **Contrato neutro e interno.** Campos, autenticação e eventos reais da Perfect Pay só serão mapeados após a autorização escrita (gate da Fase E).

## Resultados reais
- **Fonte:** resultados oficiais da Caixa pela [loteriascaixa-api](https://loteriascaixa-api.herokuapp.com/api) (`src/server/results/espelho.ts`), API pública e gratuita que republica os dados da Caixa. A Caixa (`servicebus2.caixa.gov.br`) responde HTTP 403 do firewall Azion para servidores de nuvem, mesmo em São Paulo (testado em 05/12/2026), e o app não se disfarça de navegador. Decisão do proprietário: usar a API pública. A Loteca não existe nessa API: para ela o app tenta a Caixa uma vez. Tudo é convertido e validado antes de aparecer.
- **Quando busca:** 21h30, 22h30 e 23h30 (os sorteios são por volta das 20h–21h) e 8h e 12h, para o rateio que a Caixa publica mais tarde. Horário de Brasília; no `vercel.json` fica em UTC (`30 0-2 * * *` e `0 11,15 * * *`). Concursos que não são diários simplesmente não mudam nas outras buscas.
- **Avisos:** só saem quando o concurso mais recente de uma modalidade acaba de ganhar rateio, uma vez por concurso. Buscas sem novidade não avisam ninguém. Cada execução pega o último concurso de cada modalidade, completa até 5 concursos do histórico recente (até 30) e volta aos recentes que ainda estavam sem rateio.
- **Buscar na hora:** Admin > Resultados > "Buscar resultados agora". O registro fica na auditoria (`results.synced`) e em `ingestion_runs`.
- **Proteção da rota:** com `CRON_SECRET` (32+ caracteres) definido na Vercel, só a própria Vercel dispara a busca. Sem ele, a rota funciona mas recusa nova execução antes de 10 minutos da anterior. O quadro "Prontidão do ambiente" mostra a situação e gera o valor no navegador.
- **Conflitos:** se a fonte mudar os números de um concurso já guardado, o app mantém o anterior e registra o conflito no card de Resultados para a equipe revisar.
- **Limitações conhecidas (05/12/2026):** Loteca segue com dados fictícios (a API pública não tem e a Caixa bloqueia); Timemania traz só o nome do time do coração, guardado como veio; bilhetes da Federal chegam com um zero à esquerda, que é removido.

## Notificações de resultado

- Opt-in por modalidade no Perfil; só avisos de resultado, sem publicidade.
- Uma notificação por usuário + modalidade + concurso (sem duplicatas; no banco, chave primária em `notifications_sent`).
- Entrega **simulada** (caixa de avisos no Perfil). O service worker já trata `push` e `notificationclick`; o adaptador Web Push com VAPID entra após validação em aparelhos.

## Métricas

- Eventos fechados: visita, onboarding concluído/pulado, instalação detectada (não equivale a todas as instalações), cadastro verificado, primeiro OCR válido, usuário ativo, Plus visualizado, checkout iniciado, pagamento confirmado, cancelamento, chat aberto/assumido/encerrado.
- Eventos sensíveis só o servidor grava. Propriedades por lista permitida; telefone, nome e números de jogos nunca entram (também barrados por CHECK no banco).
- Funil: pessoas distintas por etapa no período (7, 30 ou 90 dias); taxa = etapa ÷ etapa anterior.

## Custos operacionais

Custos da plataforma (OCR, OTP, infraestrutura, notificações) com orçamento e alerta a partir de 80%. Valores unitários fictícios até os contratos reais. Não é controle financeiro de jogadores.
