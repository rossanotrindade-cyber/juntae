# Estatísticas — definições

> Estatística **descritiva do passado**. Sorteios são independentes: nenhum número tem mais chance por ter saído mais ou menos. O Juntaê é um app de análises, estatísticas e organização; não realiza nem intermedeia apostas.

Fonte nesta fase: base fictícia de demonstração (30 concursos por modalidade). Cálculo no servidor em `src/server/stats/report.ts` e `src/domain/stats.ts`. API: `GET /api/estatisticas/[modalidade]?janela=N`.

## Janela por plano (aplicada no servidor)

| Plano | Janela |
|---|---|
| Free / visitante | últimos **20** concursos (pedir mais devolve 20) |
| Plus | histórico completo disponível |

## Definições

- **Ocorrências:** quantos concursos da janela tiveram o número.
- **% dos concursos:** ocorrências ÷ concursos da janela (denominador sempre exibido).
- **Atraso:** concursos desde a última ocorrência (0 = saiu no último). "> N" = não saiu na janela.
- **Pares × ímpares:** em quantos concursos saíram exatamente N números pares.
- **Dezenas repetidas (Plus):** números de um concurso que também saíram no concurso anterior.
- **Pares que mais saíram juntos (Plus):** duplas de números contadas por concurso em que ambos saíram.
- **Ciclos (Plus):** contando do concurso mais antigo da janela, um ciclo fecha quando todos os números possíveis saíram ao menos uma vez; o ciclo seguinte começa do zero. O ciclo atual mostra os números que ainda faltam.
- **Mapa de calor (Plus):** mesma frequência em grade; a tabela completa é a alternativa acessível.

Modalidades sem segmento de números simples (Super Sete, Federal, Loteca) ainda não têm estatísticas: a API responde `supported: false`.

## Gerador

- **Aleatório (todos):** combinação uniforme com a quantidade mínima de marcações, usando `crypto.getRandomValues`.
- **Filtros (Plus):** fixos, excluídos, quantidade de pares, soma mínima e máxima; amostragem por rejeição limitada (20 mil tentativas); combinações não se repetem; até 10 por vez.
- **Desdobramento (Plus):** todas as combinações simples dos números escolhidos (limite 84). Cobertura condicional explicada na tela; não muda a chance de cada combinação.
