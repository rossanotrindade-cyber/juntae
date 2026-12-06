# 03 — Inventário de dados pessoais

Sem dados reais neste documento. Base: migrations em `supabase/migrations` e código em `src/server`.

| Dado | Onde entra | Onde fica | Finalidade | Base legal (a validar com jurídico) | Quem acessa | Eliminação |
|---|---|---|---|---|---|---|
| Nome | Cadastro | `profiles.name` | Identificar o titular no app e no atendimento | Execução de contrato | Titular; equipe com `users.view` | Exclusão da conta |
| WhatsApp (E.164) | Login | `profiles.phone_e164` | Login e recuperação | Execução de contrato | Titular (mascarado); servidor. Equipe vê **mascarado**; número novo de recuperação só para `users.act` | Exclusão da conta |
| Declaração 18+ e aceite de termos/política (versão e data) | Cadastro | `profiles`, `consent_events` | Prova de aceite | Obrigação legal / exercício regular de direitos | Titular; servidor | Exclusão da conta (cascata) |
| Consentimento de marketing | Cadastro/Conta | `profiles`, `consent_events` | Comunicação promocional | **Consentimento** (revogável em Conta) | Titular | Exclusão da conta |
| Sessões (hash do token, user-agent, datas) | Login | `auth_sessions` | Manter conectado, listar aparelhos | Legítimo interesse (segurança) | Titular (aparelhos); servidor | Revogação, expiração, exclusão |
| Códigos de verificação (hash) e eventos de envio | Login | `auth_otps`, `auth_send_events` | Verificação e limites anti-abuso | Legítimo interesse (segurança) | Só servidor | Expiram (10 min); eventos usados em janelas de 1 h — **definir limpeza periódica (11)** |
| Jogos Plus | Cadastro de jogo | `game_records` | Backup na nuvem | Execução de contrato | Titular | Exclusão do jogo/conta |
| Jogos Free | Cadastro de jogo | **IndexedDB do aparelho**; servidor guarda só o registro p/ limite | Organização | Execução de contrato | Titular, no aparelho | Sair e apagar / limpar navegador |
| Imagens de comprovante (scanner) | Upload | **Memória, descartada** após leitura (OCR simulado) | Ler números | Execução de contrato | Ninguém (não persiste) | Imediata |
| Conversas e anexos do chat | Chat do bolão | `conversations`, `messages`, `attachments` | Atendimento | Execução de contrato | Titular, atendente responsável, supervisor | Exclusão da conta — **definir prazo de retenção (08)** |
| Assinatura (referências, status) | Checkout/webhook | `checkouts`, `subscriptions`, `webhook_events` | Cobrança | Execução de contrato / obrigação legal (fiscal) | Titular; admin | Exclusão (quando sem assinatura ativa) — **fiscal pode exigir retenção** |
| Inscrições de push (endpoint, chaves) | Perfil | `push_subscriptions` | Avisos de resultado | Consentimento (opt-in) | Servidor | Remoção/exclusão |
| Eventos de produto (sem dados pessoais nas propriedades) | Uso | `analytics_events`, `analytics_firsts` | Métricas agregadas | Legítimo interesse | `funnel.view` | Exclusão da conta (`forgetActor`) |
| Pedidos de recuperação (nome informado, número novo) | `/entrar/recuperar` | `account_recovery_requests` | Recuperar acesso | Legítimo interesse / contrato | `users.act` | Cascata ao excluir conta — **definir prazo** |
| Trilha de auditoria (ids, ação, sem telefone/números de jogos) | Servidor | `audit_log` (somente-inclusão) | Segurança e prestação de contas | Legítimo interesse / obrigação legal | Admin | Retenção a definir (sugestão: 5 anos) |
| Segredo do autenticador da equipe | `/admin/seguranca` | `staff_mfa` (cifrado AES-256-GCM) | 2º fator | Legítimo interesse (segurança) | Só servidor | Remoção da equipe / zerar |
| Preferências (tema, fonte), id anônimo de métricas | Aparelho | `localStorage` | Experiência | Legítimo interesse | Aparelho | Limpar navegador |

## Compartilhamento e transferências internacionais

| Fornecedor | Dado | Local | Observação |
|---|---|---|---|
| Vercel (EUA) | Todo tráfego, logs de requisição | Região gru1/iad1 | Operador; DPA da Vercel |
| Supabase (AWS) | Banco completo | Região do projeto (confirmar) | Operador; backups diários |
| Google/Apple/Mozilla Push | Endpoint + conteúdo cifrado do aviso (resultado da modalidade, sem dados pessoais) | Global | Conteúdo cifrado ponta a ponta (Web Push) |
| Twilio (futuro) | Telefone | EUA | Operador; avaliar DPA e retenção antes de ligar |
| Perfect Pay (futuro) | Referência de checkout, e-mail/CPF no checkout do provedor | Brasil | Dados de cartão **nunca** passam pelo Juntaê |
| OCR (futuro) | Imagem do comprovante | — | Exigir contrato sem treinamento e sem retenção |

Transferência internacional (Vercel, Supabase, Twilio): base no art. 33 da LGPD — **validar com jurídico** e citar na política de privacidade.
