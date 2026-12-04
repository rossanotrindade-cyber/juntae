# Avisos de resultado no aparelho (Web Push) — Fase E, parte 3

Padrões abertos, sem conta de terceiros: Push API (RFC 8030), VAPID (RFC 8292) e criptografia da mensagem (RFC 8291), pela biblioteca `web-push` 3.6.7. Os serviços de push (Google/FCM, Apple, Mozilla, Microsoft) só entregam a mensagem cifrada; não recebem dados do usuário.

## Como ligar (proprietário)

1. Admin > Configurações > "Avisos no aparelho" > **Gerar chaves**. As chaves são geradas no seu navegador e não passam pelo servidor.
2. Na Vercel (Settings > Environment Variables, ambiente Production), crie:
   - `VAPID_PUBLIC_KEY` (87 caracteres)
   - `VAPID_PRIVATE_KEY` (43 caracteres, secreta)
   - `VAPID_SUBJECT` = `mailto:` + e-mail de contato do Juntaê
3. Faça um novo deploy. Sem as três, a entrega continua simulada (lista no Perfil), sem erro.

## Fluxo

- Perfil > Notificações: marcar e salvar pede permissão do navegador e inscreve **este aparelho** (`POST /api/notificacoes/aparelho`). Desmarcar remove a inscrição.
- Publicação de resultado (Admin > Resultados > Notificar): grava uma notificação por usuário + modalidade + concurso (sem duplicar) e entrega nos aparelhos inscritos. Inscrição que o serviço diz expirada (404/410) é apagada.
- "Enviar aviso de teste" (1 por minuto) serve para a homologação em aparelho real.
- iPhone: só recebe com o app instalado na tela de início (iOS 16.4+). A tela explica isso.

## Segurança

- O servidor só envia para hosts de serviços de push conhecidos (lista em `src/server/push/webpush.ts`): impede usar o servidor para chamar endereços arbitrários.
- Endpoint e chaves do aparelho nunca vão para log. Até 10 aparelhos por conta.
- Exclusão de conta remove as inscrições.

## Homologação pendente (gate "push e instalação em aparelhos")

Roteiro em aparelho real, com print em `docs/evidencias/fase-e/`: Android Chrome e iPhone (app instalado) — ativar, receber o teste, tocar no aviso e abrir a página certa, desativar e confirmar que não chega mais.
