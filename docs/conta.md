# Conta do titular: dados pessoais, aparelhos e recuperação de acesso (Fase E, parte 2)

O Juntaê é um app de análises, estatísticas e organização de resultados de loterias. Não realiza, não intermedeia e não vende apostas.

## Direitos do titular (LGPD), em `/perfil/conta`

| Direito | Como funciona | Onde |
|---|---|---|
| Acesso e portabilidade | Botão "Baixar arquivo (JSON)": perfil, consentimentos, aparelhos, jogos na nuvem, leituras, notificações, assinatura e atendimento | `GET /api/conta/dados` |
| Correção | Nome editável (mesma validação do cadastro) | `POST /api/conta` `nome` |
| Consentimento | Novidades por WhatsApp liga/desliga; cada mudança gera registro em `consent_events` | `POST /api/conta` `marketing` |
| Exclusão | Digitar EXCLUIR. Apaga perfil, sessões, jogos, leituras, notificações, conversas e assinaturas; limpa o aparelho | `POST /api/conta/excluir` |

Regras da exclusão:
- Assinatura Plus vigente bloqueia: o titular cancela antes, para não perder o período pago sem aviso.
- Conta da equipe precisa ter o papel removido por um administrador antes (evita apagar o último admin).
- Métricas não são apagadas: o id pseudônimo (`u:<id>`) é trocado por um aleatório, preservando só totais.
- Ficam: eventos de webhook (sem dados pessoais) e a trilha de auditoria (id pseudônimo, sem nome nem telefone).

Toda ação do titular fica na auditoria (`user.name_changed`, `user.marketing_changed`, `user.device_revoked`, `user.phone_changed`, `user.data_exported`, `user.deleted`).

## Aparelhos conectados

Cada aparelho é uma família de sessões (o token é rotacionado, a família continua). A tela lista os vigentes, marca "este aparelho" e permite desconectar um ou todos os outros. Desconectado, o aparelho só volta com novo código no WhatsApp.

## Troca de número (titular ainda tem acesso)

1. Logado, informa o número novo. Número de outra conta é recusado.
2. Recebe o código no número novo e confirma.
3. O número muda (índice único decide disputas), todas as sessões são encerradas e uma nova é aberta neste aparelho. Registro `phone_change` em `consent_events`.

## Recuperação (perdeu o número antigo) — mecanismo excepcional

1. Em `/entrar` > "Perdi o acesso ao meu número": número antigo, nome do cadastro e número novo.
2. O número novo é confirmado por código. A resposta é sempre a mesma, exista ou não conta no número antigo (não revela quem tem cadastro).
3. Abre-se um pedido (no máximo um pendente por conta). **Nada muda na conta sozinho.**
4. A equipe com permissão `users.act` vê o pedido em Admin > Usuários e, antes de aprovar, segue o roteiro abaixo.
5. Aprovar troca o número e encerra todas as sessões. A decisão é atômica (um único vencedor) e auditada (`user.recovery_approved` / `user.recovery_rejected`).

### Roteiro de confirmação de identidade (equipe)

- Falar com a pessoa pelo número novo (já verificado por código).
- Conferir pelo menos dois itens que só o titular saberia: nome exato do cadastro, mês aproximado do cadastro, modalidades dos jogos salvos, se tem assinatura Plus e desde quando.
- Nunca pedir CPF, senha, foto de documento ou dados de cartão.
- Em dúvida, recusar. A pessoa pode pedir de novo.

## Testes

- Contrato (`tests/unit/persistencia.test.ts`, bloco "conta do titular"): memória, PGlite e Postgres 16 — nome e marketing, aparelhos (só o dono desconecta), troca de número, disputa do mesmo número (só uma conta leva), recuperação sem revelar cadastro e decidida uma única vez, exportação, exclusão completa com número liberado, bloqueio por assinatura vigente e por papel de equipe.
- E2E (`tests/e2e/fase-e.spec.ts`), nas três larguras, em memória e com Postgres: fluxo completo do titular, recuperação aprovada no admin, exclusão com confirmação; axe sem violações graves.
