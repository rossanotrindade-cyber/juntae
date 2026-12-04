# Fase B — entrega

**Escopo (superprompt §12):** auth/lifecycle, dados públicos, regras e conferência por modalidade; testar histórico e estados.
**Data:** 04/12/2026 · **Ambiente:** desenvolvimento, dados fictícios, integrações em mock.

> O Juntaê é um app de **análises, estatísticas e organização**: não realiza, não intermedeia e não vende apostas.

## O que foi feito

- **Regras por modalidade** (`src/domain/bet-rules.ts`): marcações aceitas e faixas de premiação das 11 modalidades, versionadas e marcadas `verified: false` até conferência na fonte oficial ([docs/regras-modalidades.md](regras-modalidades.md)).
- **Motor de conferência** (`src/domain/checking.ts`): validação antes de conferir; apostas com mais marcações contadas por combinação; sorteio duplo, trevos, Time do Coração, Mês de Sorte, colunas, bilhetes e partidas com duplos/triplos.
- **Jogos, Teimosinha e estados** (`src/domain/games.ts`): aguardando sorteio, aguardando rateio, prêmio identificado e conferido sem prêmio. Resultado provisório nunca vira prêmio. Livro de premiações idempotente: reprocessar não duplica e correção substitui.
- **Ingestão de resultados** (`src/domain/ingestion.ts`): normalização, validação, deduplicação, rateio completado sem regressão, alteração de resultado publicado só com revisão de operador (auditada) e retry com backoff exponencial.
- **Migrations Supabase** (`supabase/migrations/`): perfis, consentimentos versionados, equipe, modalidades, concursos, segmentos, faixas, revisões, execuções de ingestão, auditoria, jogos, conferências e prêmios. RLS habilitado e forçado em todas as tabelas, trigger que protege telefone verificado e trigger de auditoria em revisões.
- **Cadastro e sessão** (`src/server/auth/`): WhatsApp normalizado, 18+, termos versionados, marketing separado, OTP em mock explícito, sessão persistente com rotação, reuso detectado e revogação ([docs/auth.md](auth.md)).
- **APIs:** `/api/auth/{start,verify,signup,me,logout}`, `/api/resultados/[modalidade]` (pública, cache público) e `/api/conferir` (validação no servidor).
- **Telas:** `/entrar` (telefone → código → dados), Perfil com estado logado e sair, `/jogos/conferir` (todas as modalidades, com Teimosinha), `/termos` (rascunho).

## Comandos de teste

```bash
npm install
npm run typecheck
npm test            # inclui migrations + RLS num Postgres embutido (PGlite)
npm run build
npm run test:e2e
```

## Evidências (execução em 04/12/2026)

| Verificação | Resultado |
|---|---|
| `npm run typecheck` | sem erros |
| `npm test` | **192/192** (eram 92): conferência das 11 modalidades com casos de combinação, ingestão/revisões, Teimosinha e prêmios sem duplicidade, ciclo de autenticação (expiração, tentativas, rate limit, rotação, reuso, expiração ociosa e absoluta, logout) e **13 testes de RLS** em Postgres real: acesso cruzado entre contas, anon sem dados privados, usuário sem escrita em resultados/prêmios, sem autopromoção a equipe, telefone protegido, chaves únicas |
| `npm run build` | sucesso |
| `npm run test:e2e` | **230 passando** (eram 181), 67 pulados de propósito: cadastro completo, sessão sem novo código, logout, aparelho novo, validações, CSRF, cookie httpOnly/Lax, API pública, conferidor com Teimosinha e estados, axe A/AA nas telas novas |
| Screenshots | 12 imagens da Fase B (Pixel 7 e 1440 px), entregues fora do repositório |

## Pendências

- Conferir as regras na fonte oficial (Federal complementar, limites da Loteca, Dupla Sena e Dia de Sorte divergentes entre fontes).
- Persistência real: hoje sessões e perfis vivem na memória do servidor (somem ao reiniciar). Ligar ao Supabase quando os projetos dev/staging/prod existirem.
- Tela de "sair de todos os aparelhos" e fluxos de troca de número (propostos em `docs/auth.md`).
- Exportação/exclusão de dados pessoais (LGPD): Fase C/D.

## Riscos

- **Regras não verificadas:** um erro de faixa geraria conferência errada. Mitigado por `verified: false`, rótulo de resultado indicativo e checklist de verificação por operador.
- **Provedor de WhatsApp:** se a política não for aprovada, o cadastro precisa de outra decisão do proprietário.
- **Rate limit em memória:** não vale entre várias instâncias. Em produção vai para o banco ou para o provedor de OTP.

## Próximo passo

**Fase C:** jogos salvos (IndexedDB no Free, backup Plus), limite de 5 jogos aplicado no servidor, OCR em mock com cota atômica (3/30), estatísticas e geradores, exportação/importação.
