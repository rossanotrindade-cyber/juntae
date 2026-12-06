# 09 — Plano de resposta a incidentes

**Responsável (controlador):** proprietário do Juntaê. **Apoio técnico:** Claude (sessões do projeto). **Jurídico:** a contratar. **Canal de crise:** WhatsApp do proprietário + thread do projeto. Não apagar evidências nem executar ação irreversível sem autorização do proprietário.

## Etapas

| # | Etapa | O que fazer |
|---|---|---|
| 1 | Detecção | Fontes: Admin › Permissões (auditoria), logs da Vercel, alertas da Vercel/Supabase/GitHub, relato de cliente. Anotar data/hora de tudo. |
| 2 | Classificação | Crítico: dados de clientes expostos, invasão do painel, chave privilegiada vazada. Alto: conta de cliente sequestrada, fraude em assinatura. Médio: indisponibilidade, abuso de custos. |
| 3 | Contenção | Ver "ações rápidas" abaixo. |
| 4 | Preservação de evidências | Exportar logs da Vercel e a auditoria (Admin › Permissões); print com horário; **não** apagar registros (a auditoria é somente-inclusão). |
| 5 | Revogação | Encerrar sessões, remover papéis, zerar autenticadores, trocar segredos. |
| 6 | Correção | PR com a correção e teste que reproduz o problema. |
| 7 | Recuperação | Publicar, conferir no site, restaurar backup se necessário (10). |
| 8 | Impacto nos titulares | Quais dados, quantos titulares, risco (ex.: telefone + nome). |
| 9 | Comunicação interna | Proprietário decide; registrar decisões. |
| 10 | ANPD e titulares | Se houver risco ou dano relevante: comunicar à ANPD e aos titulares em até **3 dias úteis** do conhecimento (Resolução CD/ANPD nº 15/2024), pelo formulário do site da ANPD. Validar com jurídico. |
| 11 | Causa raiz | Linha do tempo e "por que" até a causa. |
| 12 | Prevenção | Teste automatizado + item na rotina (13). |

## Ações rápidas de contenção

| Situação | Ação |
|---|---|
| Invasão do painel / conta de funcionário comprometida | Admin › Permissões › Remover (encerra sessões e autenticador). Se for administrador, só o proprietário remove. |
| Conta de cliente sequestrada | Admin › Usuários › Encerrar sessões. Se o número foi trocado indevidamente, recusar pedidos de recuperação pendentes. |
| Suspeita sobre todas as sessões | Trocar `AUTH_SECRET` na Vercel e publicar: **todos** saem e precisam entrar de novo; autenticadores da equipe ficam ilegíveis (cadastrar de novo). |
| Vazamento da senha do banco | Supabase › Database › Reset password; atualizar `POSTGRES_*` na Vercel (a integração atualiza) e publicar. |
| Vazamento de chave do Supabase (service role/secret) | Supabase › Settings › API › rotacionar; conferir que o app não depende dela (não depende). |
| Vazamento de `CRON_SECRET`, `VAPID_*`, `BILLING_WEBHOOK_SECRET` | Gerar novo valor (Admin › Configurações tem gerador), salvar na Vercel, publicar. VAPID novo exige reinscrever aparelhos. |
| Token do GitHub ou conta da Vercel | Revogar tokens, revisar membros e integrações, ativar/confirmar 2FA. |
| Fraude de assinatura | Admin › Assinaturas › Reconciliar; webhook pode ser desligado removendo `BILLING_WEBHOOK_SECRET`. |
| Ataque de indisponibilidade | Vercel › Firewall › Attack Challenge Mode; regras de limite por IP. |
| Proprietário perdeu o celular do autenticador | Pela sessão de banco (Supabase SQL Editor): `delete from staff_mfa where profile_id = '<id do proprietário>';` e cadastrar de novo. Registrar o motivo. |
| Comprometimento de fornecedor | Seguir o comunicado do fornecedor; trocar segredos ligados a ele. |

## Contatos

| Quem | Canal |
|---|---|
| Proprietário | WhatsApp (fora deste documento) |
| ANPD | https://www.gov.br/anpd — comunicação de incidente |
| Vercel / Supabase / GitHub | Suporte pelos painéis |
| Jurídico | A definir |
