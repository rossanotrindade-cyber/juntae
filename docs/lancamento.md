# Checklist de lançamento e homologação (Fase E)

> O Juntaê é um app de **análises, estatísticas e organização** de resultados de loterias. Não realiza, não intermedeia e não vende apostas. Cada pedido de autorização abaixo deve descrever o produto assim.

Regra da Fase E: cada integração real só é ligada depois que o seu gate estiver documentado. Até lá ela segue em mock, e o restante do app continua funcionando.

## 1. Infraestrutura (sem gate jurídico, depende só de contas do proprietário)

| Passo | Quem faz | Situação |
|---|---|---|
| Criar conta Supabase (entrar com GitHub) e um projeto `juntae-dev` na região São Paulo (sa-east-1) | Rossano | Pendente |
| Passar para o ambiente da sessão: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` (só servidor) e a chave anon | Rossano (segredos do ambiente, nunca no chat) | Pendente |
| Aplicar as migrations de `supabase/migrations/` no projeto dev e rodar os testes de RLS contra ele | Claude | Pendente |
| Trocar os serviços em memória por repositórios Supabase, mantendo os mesmos contratos e testes | Claude | Pendente |
| Criar conta Vercel (entrar com GitHub) e importar o repositório `juntae` como projeto de preview | Rossano | Pendente |
| Configurar as variáveis na Vercel: `NEXT_PUBLIC_APP_ENV=staging`, `AUTH_SECRET`, `BILLING_WEBHOOK_SECRET`, variáveis Supabase | Rossano, com instruções do Claude | Pendente |
| Validar no preview: instalação PWA e push em iOS Safari e Android Chrome reais | Rossano (aparelhos) + Claude (roteiro) | Pendente |

## 2. Gates externos (cada um libera só a sua integração)

| Gate | Flag | O que o proprietário precisa obter |
|---|---|---|
| Marca e domínio | — | Busca de anterioridade no INPI para "Juntaê" e registro do domínio |
| Revisão jurídica | `bolaoCommercial` | Parecer sobre o posicionamento, o atendimento do Bolão do Dia, 18+, termos e privacidade |
| Fonte de resultados | `realResults` | Permissão documentada para usar os dados de loterias.caixa.gov.br |
| Assinatura do app | `realCheckout` | Autorização escrita da Perfect Pay para vender a assinatura de um app de análises |
| Código por WhatsApp | `realOtp` | Conta Twilio com Verify e aprovação do canal WhatsApp |
| Leitura de comprovantes | `realOcr` | Escolha do provedor de OCR e comprovantes reais autorizados para teste |

## 3. Homologação antes de ligar cada flag

1. Credenciais apenas nos segredos do ambiente (nunca no repositório nem no bundle; o teste de guardrails verifica o bundle).
2. Testes unitários e e2e verdes com a flag ligada em staging.
3. Contrato real comparado ao mock (campos, assinatura do webhook, idempotência, erros).
4. Teste manual roteirizado em aparelho real, com evidência (screenshot) em `docs/evidencias/fase-e/`.
5. Plano de volta: desligar a flag no painel de administração volta ao mock sem perda de dados.

## 4. Antes da publicação comercial

- Todos os gates da seção 2 documentados.
- Termos e política de privacidade finais publicados em `/termos` e `/privacidade`.
- Remoção dos rótulos "demo" apenas para os dados vindos da fonte autorizada.
- Revisão de custos reais (OCR, WhatsApp, banco, hospedagem) no módulo de custos.
- Revisão de segurança: RLS, rate limit, headers, segredos, logs sem dados pessoais.
