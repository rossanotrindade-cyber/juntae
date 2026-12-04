# Fase C — entrega

**Escopo (superprompt §12):** jogos local/Plus, OCR mock e cota, estatísticas e geradores, exportação/importação e backup.
**Data:** 04/12/2026 · **Ambiente:** desenvolvimento, dados fictícios, integrações em mock.

> O Juntaê é um app de **análises, estatísticas e organização**: não realiza, não intermedeia e não vende apostas.

## O que foi feito

- **Jogos salvos** (`src/server/games/store.ts`, `/api/jogos`, `/api/jogos/[id]`): Free guarda o jogo **no aparelho** (IndexedDB, `src/lib/local-games.ts`) e o servidor guarda só o registro (sem números) para aplicar o limite de **5 jogos**; Plus guarda o jogo completo como backup na nuvem. Downgrade não apaga nada: só bloqueia novas inclusões. Excluir sempre funciona.
- **Telas de jogos:** `/jogos` (lista com status de conferência, filtros por modalidade e status, exclusão com confirmação, aviso de risco de perda no Free, jogos "em outro aparelho"), `/jogos/novo` (todas as modalidades, Teimosinha, próximo sorteio).
- **Backup e sincronização** (`src/domain/sync.ts`): backup JSON baixado no aparelho (livre, também serve como exportação de privacidade), restauração validada, fusão por id com "mais recente vence" e exclusões que não ressuscitam. Plus: exportação TXT/PDF (`/api/jogos/exportar`) e importação em lote (`/api/jogos/importar`).
- **Scanner com OCR simulado** (`/api/scanner`, `/jogos/scanner`): login obrigatório, limite de 8 MB, tipo real pelos bytes (JPG/PNG/WebP), **reserva atômica da cota antes da leitura**, idempotência por chave, falha técnica e "não é comprovante" não contam. Cota Free 3 / Plus 30 por mês civil de São Paulo, sem acúmulo. Revisão obrigatória: números ilegíveis ficam em branco e nunca são completados. A imagem é descartada.
- **Estatísticas** (`/api/estatisticas/[modalidade]`, `/analises`): frequência, menos frequentes, atraso, pares × ímpares (Free, janela 20 aplicada no servidor); mapa de calor, repetidas, pares juntos e ciclos (Plus). Definições em [estatisticas.md](estatisticas.md).
- **Gerador** (aba Gerador de cada modalidade, `/api/gerador`): aleatório livre; filtros e desdobramento Plus, verificados no servidor; "Salvar" leva ao cadastro já preenchido.
- **Conferência de vários jogos** (`/api/conferir/lote`): até 5 jogos no Free (os do aparelho) e até 500 no Plus.
- **Perfil:** uso real do mês (`/api/uso`) e alternância Free/Plus **só em desenvolvimento** (`/api/dev/plano`, 404 em produção) para testar limites sem pagamento.
- **Banco** (`supabase/migrations/20261204000200_fase_c_planos_cota.sql`): `profiles.plan` protegido contra alteração pelo cliente, trigger que recusa o 6º jogo ativo do Free (com trava no perfil), trigger que impede Free de gravar números na nuvem, tabela `scan_reservations` com RLS e funções `reserve_scan`/`finish_scan` (`SELECT … FOR UPDATE`, só `service_role`).

## Comandos de teste

```bash
npm install
npm run typecheck
npm test                 # 218 testes, inclui migração da Fase C no PGlite
npm run build
npm run test:e2e         # 255 passam (72 pulados: evidências e combinações irrelevantes)
EVIDENCE=1 npm run test:e2e -- tests/e2e/evidence-c.spec.ts --project=android --project=desktop-1440
```

## Evidências (execução em 04/12/2026)

- Vitest: 10 arquivos, **218 testes passando** (novos: `tests/unit/fase-c.test.ts` com 18 e `tests/unit/db-fase-c.test.ts` com 8).
- Playwright: **255 passando**, 0 falhas, em 320 px, Pixel 7 e 1440 px. Novos: `tests/e2e/fase-c.spec.ts` (visitante, limite Free pela tela e pela API, scanner com falha/ilegível/cota/tipo falso, janela de estatísticas, gerador Free × Plus, exportação TXT) e axe em `/jogos/novo` e `/jogos/scanner`.
- Screenshots (Android e desktop): pasta `fase-c/` do projeto — cadastro, meus jogos Free e Plus, scanner e revisão de ilegíveis, análises Free e Plus, gerador Free e desdobramento Plus, perfil com plano de teste.

## Pendências

- OCR real (Google Cloud Vision recomendado) só após o gate de testes com comprovantes autorizados.
- Persistência real: hoje jogos, cota e sessões ficam em memória do processo (somem ao reiniciar o servidor). O adaptador Supabase usa a migração desta fase; falta ligar quando os projetos Supabase existirem.
- Plano Plus real vem do webhook verificado do pagamento (Fase D); a alternância atual é só de desenvolvimento.
- Estatísticas específicas de Super Sete, Federal e Loteca; relatório do jogo individual.
- Sincronização automática Free entre aparelhos não existe por desenho (Free é local); só backup manual.

## Riscos

- Free depende do armazenamento do navegador: limpar dados apaga os jogos. Mitigação: aviso fixo e backup JSON.
- Modo privado sem IndexedDB: jogos ficam só na aba (avisado na tela).
- Regras das modalidades seguem `verified: false` até conferência na fonte oficial.

## Próximo passo

Fase D: administração, chat mock, métricas, web push, assinatura mock e reconciliação.
