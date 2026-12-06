# 12 — Relatório final de homologação

**Data:** 06/12/2026 · **Versão:** main após PRs #15 e #16 (+ #17 em revisão) · **Base inicial:** `480be6f`

## Resultado: **NÃO HOMOLOGADO**

Não há vulnerabilidade **crítica** conhecida em aberto, e as duas **altas** de código foram corrigidas. A homologação não é possível ainda porque:

1. **Teste de restauração de backup não executado** (VULN-11, alto) — exigência explícita do protocolo (§20, §25).
2. **Configurações externas essenciais pendentes**: proteção da branch `main`/visibilidade do repositório, desligar cadastro do Supabase Auth, forçar SSL no banco, regras de limite no firewall (11).
3. **Login por WhatsApp real ainda não ligado**: no site principal, novos logins estão fechados por segurança até a Twilio; o fluxo real precisa ser testado (incluindo limites e custos).
4. **Revisão independente por especialista humano** recomendada antes da publicação comercial (§27).

Ausência de vulnerabilidades detectadas **não** significa ausência de vulnerabilidades.

## Números

| Gravidade | Encontradas | Corrigidas | Pendentes |
|---|---|---|---|
| Crítico | 3 | 3 | 0 |
| Alto | 3 | 2 | 1 |
| Médio | 12 | 7 | 5 |
| Baixo | 4 | 1 | 3 |
| Informativo | 5 | — | — |

Detalhes: 04. Correções e arquivos: 05.

## Controles implementados

- Ambiente de produção detectado pela própria Vercel (fail-closed); código de verificação nunca na tela em produção.
- Ferramentas de desenvolvimento e checkout simulado inexistentes no site publicado.
- Webhook de pagamento desligado até existir segredo e mecanismo oficial do provedor.
- 2º fator TOTP obrigatório para toda a equipe; comprovante por aparelho; anti-replay; limite de erros; segredo cifrado.
- Proprietário intocável; ninguém altera o próprio papel; só o proprietário cria administradores; desligamento encerra sessões na hora.
- Fila de atendimento com dados mínimos; conteúdo só após assumir.
- Limite contra descoberta de clientes pela troca de número; open redirect fechado.
- Logout limpa cache e oferece apagar dados do aparelho.
- Auditoria de consultas à carteira; trilha de auditoria somente-inclusão.
- Funções do banco com `search_path` fixo; funções de trigger sem execução pública.
- CI: `npm audit` (bloqueia alta/crítica), typecheck, 350+ testes, SBOM, CodeQL; Dependabot semanal.

## Testes

Executados: 07 (bateria §23 — 19 de 20 aprovados). **Não executados:** restauração de backup; DAST automatizado em homologação; integrações reais (Twilio, Perfect Pay, OCR); iPhone instalado.

## Riscos residuais

| Risco | Tratamento |
|---|---|
| Backup não testado | Executar item 3 do 11 |
| Repositório público | Decisão do proprietário (11, itens 4–5) |
| CSP com `'unsafe-inline'` | Aceito até migração para nonce |
| Banco aberto a qualquer IP | Aceito (Vercel com IP dinâmico); senha forte + SSL |
| Exclusão de conta sem reautenticação | Após Twilio, pedir código |
| Sem alertas automáticos | Itens 6, 7, 10 do 11 |
| Sessão de cliente longa (90 dias sem uso) | Desenho aprovado (código só no 1º cadastro); reuso de token derruba a família |

## Alterações realizadas

PRs #15 e #16 publicados; #17 em revisão. Nenhum dado apagado, nenhuma mudança de preço, plano, identidade visual ou funcionalidade comercial. Mudanças de experiência aprovadas pelo proprietário: login novo fechado até a Twilio; autenticador obrigatório para a equipe.

## Custos adicionais

| Item | Custo | Obrigatório? |
|---|---|---|
| GitHub Pro (proteger branch com repositório privado) | US$ 4/mês | Só se tornar o repositório privado |
| Projeto temporário no Supabase para teste de restauração | Proporcional às horas (baixo) | Sim, para homologar |
| PITR do Supabase | Add-on pago | Opcional (RPO de minutos) |
| Revisão por especialista humano | A orçar | Recomendado |
| Jurídico LGPD | A orçar | Recomendado antes do lançamento |

## Síntese executiva

O Juntaê estava aberto a quem soubesse um número de telefone. Isso foi fechado no mesmo dia, junto com o "Plus de graça" e o pagamento falso. O painel da equipe agora pede o código de um app autenticador, e ninguém consegue tirar o dono do comando. Falta provar que o backup volta, ajustar alguns botões no Supabase e no GitHub e ligar o WhatsApp real. Depois disso, a recomendação é uma revisão por especialista humano antes de abrir para clientes.
