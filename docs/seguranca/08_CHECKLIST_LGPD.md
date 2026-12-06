# 08 — Checklist LGPD

Validação jurídica profissional **ainda não feita** (decisão do proprietário em 05/12/2026: fica para depois). Itens marcados "jurídico" dependem dela.

| Item | Situação | Onde |
|---|---|---|
| Inventário de dados, finalidade e base legal | Feito (bases a validar — jurídico) | 03 |
| Aviso de privacidade e termos versionados com aceite registrado | Feito (versão `2026-12-dev`) — texto final: jurídico | `/privacidade`, `/termos`, `consent_events` |
| Acesso aos dados (portabilidade) | Feito: download JSON em Conta e dados | `/perfil/conta`, `/api/conta/dados` |
| Correção | Feito: nome; troca de número com verificação | `/perfil/conta` |
| Exclusão da conta e dados | Feito (bloqueada se houver assinatura ativa ou papel de equipe) | `src/server/account.ts` |
| Revogação de consentimento de marketing | Feito, com histórico | `/perfil/conta` |
| Controle de comunicações promocionais | Feito (opt-in, desligado por padrão) | Cadastro |
| Minimização | Feito: telefone mascarado na equipe; métricas sem dados pessoais; comprovante não guardado; auditoria sem telefone | — |
| Maiores de 18 | Declaração no cadastro | `profiles.adult_declared_at` |
| Segurança (art. 46) | Ver 01–07 | — |
| Retenção definida | **Pendente**: definir prazos para conversas, pedidos de recuperação, eventos de envio de código e auditoria (sugestão: conversas 12 meses após encerrada; recuperação 6 meses após decidida; eventos de envio 30 dias; auditoria 5 anos) — jurídico | 13 |
| Encarregado (DPO) e canal do titular | **Pendente**: nomear e publicar contato na política | — |
| Operadores e transferência internacional (Vercel, Supabase, Twilio) | **Pendente**: citar na política e guardar DPAs — jurídico | 03 |
| Relatório de impacto (RIPD) | Recomendado antes do lançamento comercial (WhatsApp + dados de uso) — jurídico | — |
| Plano de resposta a incidentes (Res. CD/ANPD nº 15/2024: comunicar em 3 dias úteis quando houver risco relevante) | Feito | 09 |
| Aceite dos termos não autoriza qualquer uso comercial | Respeitado: marketing só com consentimento separado | — |
| Posicionamento | App de análises e organização; **não** intermedeia nem vende apostas | Textos do app |
