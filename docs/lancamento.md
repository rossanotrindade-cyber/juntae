# Checklist de lançamento e homologação (Fase E)

> O Juntaê é um app de **análises, estatísticas e organização** de resultados de loterias. Não realiza, não intermedeia e não vende apostas. Cada pedido de autorização abaixo deve descrever o produto assim.

Regra da Fase E: cada integração real só é ligada depois que o seu gate estiver documentado. Até lá ela segue em mock, e o restante do app continua funcionando.

## 1. Infraestrutura (sem gate jurídico, depende só de contas do proprietário)

| Passo | Quem faz | Situação |
|---|---|---|
| Criar conta Supabase e o projeto `juntae-dev` | Rossano | ✅ Feito (04/12/2026) |
| Criar conta Vercel e importar o repositório `juntae` | Rossano | ✅ Feito (equipe Mogzy) |
| Ligar Supabase → Vercel pela integração oficial (chaves vão direto, sem passar por ninguém) | Rossano | ✅ Feito |
| Trocar os serviços em memória por repositórios Postgres, mantendo os mesmos contratos e testes | Claude | ✅ Feito (suíte de contrato em memória, PGlite e Postgres 16) |
| Aplicar as migrations automaticamente no build | Claude | ✅ Feito (`scripts/migrate.mjs`) |
| Validar cadastro, sessão e admin no site publicado | Claude + Rossano | ✅ Deploy aplicou as migrations; Rossano testou o site em 04/12/2026 |
| Definir `BOOTSTRAP_ADMIN_PHONES` (telefone do proprietário) na Vercel para virar admin | Rossano | ✅ Feito (04/12/2026, PR #8 aceita qualquer formato do número) |
| Definir `AUTH_SECRET` próprio antes do lançamento (gerar em Admin > Configurações > Prontidão do ambiente; trocar desconecta todos) | Rossano | Pendente (hoje: derivado do segredo JWT do Supabase) |
| Definir `BILLING_WEBHOOK_SECRET` | Rossano | Só depois da autorização da Perfect Pay |
| Painel "Prontidão do ambiente" no admin (o que falta, sem mostrar valores) | Claude | ✅ Feito (Fase E parte 4) |
| Direitos do titular (exportar, corrigir, excluir), aparelhos, troca de número e recuperação de acesso | Claude | ✅ Feito (Fase E parte 2, `docs/conta.md`) |
| Web Push real (VAPID) e cabeçalhos CSP/HSTS | Claude | ✅ Feito (Fase E parte 3, `docs/push.md`) |
| Gerar chaves VAPID no admin e colar `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` na Vercel | Rossano | ✅ Feito (04/12/2026) |
| Validar instalação PWA e push em aparelhos reais | Rossano (aparelhos) + Claude (roteiro) | Parcial: aviso de teste recebido no celular do Rossano no site principal (04/12/2026). Falta iPhone instalado na tela de início |

## 2. Gates externos (cada um libera só a sua integração)

| Gate | Flag | O que o proprietário precisa obter |
|---|---|---|
| Marca e domínio | — | Registro do domínio (busca no INPI descartada pelo proprietário em 05/12/2026) |
| Revisão jurídica | `bolaoCommercial` | Parecer sobre o posicionamento, o atendimento do Bolão do Dia, 18+, termos e privacidade |
| Fonte de resultados | `realResults` | **Ligado (05/12/2026).** Decisão do proprietário: usar só a informação pública do portal da Caixa, sem pedido de autorização. Ver [operacao.md](operacao.md#resultados-reais) |
| Assinatura do app | `realCheckout` | Autorização escrita da Perfect Pay para vender a assinatura de um app de análises |
| Código por WhatsApp | `OTP_PROVIDER` | Conta Twilio com Verify e aprovação do canal WhatsApp. Adaptador pronto; passos em [auth.md](auth.md#produção-gate) |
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
