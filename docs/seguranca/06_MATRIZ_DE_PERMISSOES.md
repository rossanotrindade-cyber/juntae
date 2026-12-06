# 06 — Matriz de permissões

Fonte: `src/server/admin/staff.ts` e `admin/modules.ts`. Toda verificação é **no servidor**, a cada requisição. Equipe precisa do **2º fator confirmado** (12 h por aparelho) em qualquer site publicado.

## Papéis

| Papel | Como se obtém |
|---|---|
| Proprietário | Telefone em `BOOTSTRAP_ADMIN_PHONES` (variável da Vercel). Tem papel de Administrador e proteções extras |
| Administrador | Concedido **só pelo proprietário** |
| Supervisor, Atendente, Operador de resultados | Concedido por Administrador ou proprietário |
| Cliente | Cadastro verificado |
| Visitante | Sem sessão |

## Ações

| Ação | Visitante | Cliente | Atendente | Operador | Supervisor | Admin | Proprietário |
|---|---|---|---|---|---|---|---|
| Ver resultados, análises, planos | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Próprios jogos, conta, exportar/excluir próprios dados | — | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Dados de outro cliente | — | — | só conversa **assumida** | — | conversas | ✓ (lista mascarada) | ✓ |
| Fila de atendimento | — | — | nome, bolão, horário | — | completa | completa | completa |
| Transferir/encerrar conversa | — | encerrar a própria | se responsável | — | ✓ | ✓ | ✓ |
| Dashboard, funil, usuários (ver) | — | — | — | — | ✓ | ✓ | ✓ |
| Encerrar sessões de usuário, decidir recuperação | — | — | — | — | — | ✓ | ✓ |
| Resultados: ver, buscar, reprocessar, notificar | — | — | — | ✓ | — | ✓ | ✓ |
| Assinaturas, custos, configurações | — | — | — | — | — | ✓ | ✓ |
| Conceder papel (exceto Administrador) | — | — | — | — | — | ✓ | ✓ |
| Conceder/remover Administrador | — | — | — | — | — | — | ✓ |
| Alterar o próprio papel | — | — | — | — | — | — | — |
| Remover/rebaixar o proprietário | — | — | — | — | — | — | — |
| Zerar autenticador de alguém | — | — | — | — | — | — | ✓ |
| **Exportar a carteira de clientes** | — | — | — | — | — | — | **não existe no sistema** |

Se no futuro for criada exportação de clientes: só proprietário, 2º fator recente, confirmação digitada e auditoria (§5).

## Desligamento de colaborador

1. Admin › Permissões › **Remover** (admin só pelo proprietário).
2. O sistema encerra **na hora** todas as sessões e apaga o autenticador da pessoa; registra `staff.revoked`.
3. Se a pessoa tinha acesso a contas de fornecedores (Vercel, Supabase, GitHub), remover lá também e trocar segredos que ela conhecia (09).

## Contas compartilhadas

Proibidas: cada pessoa entra com o próprio WhatsApp e o próprio autenticador; a auditoria registra o id individual.
