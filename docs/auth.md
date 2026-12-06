# Cadastro, sessão e recuperação de acesso (Fase B)

**Implementação atual:** `src/server/auth/service.ts`, em memória, com o mesmo contrato que o adaptador Supabase terá. O envio do código usa um **provedor simulado explícito** (`OTP_PROVIDER` vazio ou `mock`) até a Twilio ser ligada (ver Produção). O código só aparece na tela quando o provedor é o mock **e** `NEXT_PUBLIC_APP_ENV` não é `production`. No ambiente de produção o mock se recusa a enviar.

## Quando pedimos cadastro

Só para salvar jogos, usar o scanner, abrir chat ou assinar. Resultados, histórico, calendário e conferência avulsa são livres.

## Fluxo

1. **Telefone** → normalizado para E.164 brasileiro de celular (`+55 DDD 9XXXXXXXX`), DDD validado.
2. **Código** (6 dígitos) por WhatsApp. Expira em 10 min, 5 tentativas, uso único, reenvio após 60 s, até 5 envios por número e 20 por IP por hora. Guardado só como HMAC; nunca vai para log.
3. **Número novo** → ticket de cadastro (15 min, uso único) → nome, declaração 18+, aceite de termos e política **na versão vigente**, marketing opcional e separado.
4. **Número já cadastrado** → sessão direto (é assim que se entra num aparelho novo).

## Sessão

- Cookie `jt_session` httpOnly, SameSite=Lax, Secure fora de desenvolvimento. Token opaco, guardado só como HMAC.
- Uso cotidiano **não pede código**: a sessão desliza enquanto houver uso (expira após 90 dias sem uso; limite absoluto de 365 dias, depois disso novo código).
- Rotação a cada 24 h de uso. Reapresentar um token já rotacionado (sinal de roubo) revoga **toda a família** de sessões daquele aparelho.
- Logout revoga a sessão; "sair de todos os aparelhos" (`logoutAll`) revoga todas.
- POST de outra origem é recusado (403). Informar só o telefone nunca autentica.

## Recuperação de acesso e troca de aparelho/número (mecanismo excepcional)

| Situação | Mecanismo | Status |
|---|---|---|
| Aparelho novo, mesmo número | Novo código por WhatsApp no número verificado | Implementado e testado |
| Perdeu o aparelho, mantém o número (chip recuperado) | Igual acima + "sair de todos os aparelhos" a partir da nova sessão | Serviço implementado; botão na UI na Fase D |
| Trocou de número, ainda tem o antigo | Logado, verifica o número novo por código; o antigo recebe aviso | Proposta (Fase D) |
| Trocou de número e **não** tem mais o antigo | Atendimento humano com verificação reforçada (dados do cadastro, histórico); troca auditada em `audit_log`; período de espera antes de efetivar | Proposta; depende de revisão jurídica e de política do provedor |

Nunca trocamos o número só porque alguém pediu: toda troca exige verificação e fica registrada.

## Produção (gate)

O login continua com a autenticação própria do app (sessões e rotação já prontas). Só a entrega do código muda: **Twilio Verify, canal WhatsApp** (`src/server/auth/otp-adapter.ts`, API REST sem SDK).

- **Desligado por padrão.** Liga só com `OTP_PROVIDER=twilio-verify` **e** as três chaves em formato válido: `TWILIO_ACCOUNT_SID` (AC…), `TWILIO_AUTH_TOKEN` e `TWILIO_VERIFY_SERVICE_SID` (VA…). Se faltar algo, segue no mock (falha fechada). `TWILIO_VERIFY_CHANNEL=sms` troca o canal, só se o proprietário decidir.
- A Twilio gera, envia e confere o código; o app guarda só um marcador para manter validade, limite de tentativas (conferido **antes** de perguntar à Twilio) e uso único.
- Falha da Twilio vira mensagem amigável ("Não foi possível enviar o código agora") e não consome o pedido.
- **Ordem para ligar:** (1) proprietário cria o serviço Verify e libera o WhatsApp na Twilio; (2) cola as três chaves na Vercel (Production); (3) teste com um número real; (4) `OTP_PROVIDER=twilio-verify` e nova publicação. O site principal já é produção (`VERCEL_ENV`): sem a Twilio ligada, novos logins ficam fechados (503 `otp_unavailable`); com ela, reabrem. O quadro "Prontidão do ambiente" mostra cada passo.
- Se o WhatsApp não for aprovado, não contornamos: a decisão volta ao proprietário.

Cuidado de infraestrutura: o rate limit por IP usa o primeiro valor de `x-forwarded-for`, confiável apenas atrás da Vercel (que reescreve o cabeçalho).
