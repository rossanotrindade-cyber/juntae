# Regras das modalidades — estado de verificação

O Juntaê **confere** jogos; não registra nem vende apostas. As regras abaixo servem para validar o jogo informado pelo usuário e calcular as faixas atingidas.

**Status:** `verified: false` em todas (`src/domain/bet-rules.ts`). Em 04/12/2026 a fonte oficial (loterias.caixa.gov.br) não pôde ser acessada a partir do ambiente de desenvolvimento. As quantidades foram cruzadas com fontes secundárias de 2026 ([Espaço do Povo](https://espacodopovo.com.br/loterias-caixa/), [Sortesena](https://sortesena.com.br/blog/probabilidades-loterias-caixa)). Antes de produção, um operador precisa conferir cada linha na fonte oficial, mudar `verified` para `true` e registrar data e responsável (coluna `modalities.rules_verified_at/by`).

| Modalidade | Sorteio | Marcações aceitas | Faixas conferidas | Confirmado em fonte secundária? |
|---|---|---|---|---|
| Mega-Sena | 6 de 1–60 | 6 a 20 | 6, 5, 4 acertos | Sim (6–20; existência de quina e quadra) |
| Lotofácil | 15 de 1–25 | 15 a 20 | 15, 14, 13, 12, 11 | Marcações sim; faixas não |
| Quina | 5 de 1–80 | 5 a 15 | 5, 4, 3, 2 | Marcações sim; faixas não |
| Lotomania | 20 de 00–99 | exatamente 50 | 20, 19, 18, 17, 16, 15 e 0 | 50 e prêmio por 0 acertos sim; demais faixas não |
| Timemania | 7 de 1–80 + time | 10 + Time do Coração | 7, 6, 5, 4, 3 + Time do Coração | 10 + time sim; faixas não |
| Dupla Sena | 2 × 6 de 1–50 | 6 a 15 | 6, 5, 4, 3 em cada sorteio | Marcações divergem entre fontes (6 vs 6–15) |
| Federal | 5 bilhetes de 5 algarismos | 1 bilhete | 1º a 5º prêmio (exato) | Não. Aproximações, milhar, centena e dezena **não** são conferidas ainda |
| Loteca | 14 partidas | 1 a 3 palpites por partida | 14 e 13 acertos | Não. Limites de duplos/triplos por volante **não** aplicados |
| Dia de Sorte | 7 de 1–31 + mês | 7 a 15 + Mês de Sorte | 7, 6, 5, 4 + Mês de Sorte | Marcações divergem entre fontes (7 vs 7–15) |
| Super Sete | 1 algarismo por coluna (7) | 1 a 3 por coluna, 7 a 21 no total | 7, 6, 5, 4, 3 colunas | Não |
| +Milionária | 6 de 1–50 + 2 trevos de 1–6 | 6 a 12 números, 2 a 6 trevos | 6+2, 6+1/0, 5+2, 5+1/0, 4+2, 4+1/0, 3+2, 3+1, 2+2, 2+1 | Parcial (6 números e 2 trevos) |

## Como a conferência conta combinações

Uma aposta com mais marcações que o mínimo equivale a várias apostas simples. Para cada faixa, contamos quantas apostas simples a atingem:

- Números: `C(acertos, k) × C(marcados − acertos, mínimo − k)`. Ex.: Mega-Sena com 7 números e a sena → 1 sena e 6 quinas.
- Colunas (Super Sete) e partidas (Loteca): cada posição contribui com 1 forma de acertar e `opções − 1` de errar; a distribuição sai por convolução.
- +Milionária: produto entre combinações de números e de trevos.

O valor exibido é `combinações × valor por ganhador publicado`, sempre rotulado como indicativo.
