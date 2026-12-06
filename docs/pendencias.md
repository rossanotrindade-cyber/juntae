# Pendências, gates e itens a confirmar

> **Posicionamento:** o Juntaê é um app de **análises, estatísticas e organização** de resultados de loterias. Ele **não realiza, não intermedeia e não vende apostas**, nem recebe valores de jogos. Os gates abaixo não mudam isso: existem porque fornecedores e a fonte de dados tratam o tema "loterias" com regras próprias, e precisamos de autorização documentada que descreva o produto como ele é.

## Gates externos (bloqueiam só a integração afetada)

| Gate | Afeta | Situação |
|---|---|---|
| Domínio para "Juntaê" | Publicação comercial | Não iniciado. Busca no INPI descartada pelo proprietário (05/12/2026) |
| Revisão jurídica: posicionamento como app de análises, atendimento do Bolão do Dia, dados, 18+ | Módulo comercial do Bolão, termos, privacidade | Não iniciado — flag `bolaoCommercial` desligada |
| Fonte de resultados | Ingestão real | **Em operação** com os resultados oficiais da Caixa pela loteriascaixa-api, API pública (decisão do proprietário, 05/12/2026, sem pedido de autorização; a Caixa bloqueia servidores de nuvem). Loteca segue com dados fictícios: a API não tem. Revisão jurídica fica para depois |
| Autorização escrita Perfect Pay para a **assinatura do app** (descrevendo o produto como app de análises que não realiza apostas, mencionando o atendimento do Bolão) | Checkout e webhook reais | Não iniciado — flag `realCheckout` desligada |
| Aprovação de política do provedor de OTP por WhatsApp (Twilio Verify) | Cadastro real | Conta Twilio em cadastro pelo proprietário (05/12/2026). Adaptador pronto e desligado (ver [auth.md](auth.md#produção-gate)) |
| Testes com comprovantes reais autorizados | OCR real | Não iniciado — flag `realOcr` desligada |
| Validação de push e instalação em aparelhos reais (iOS Safari, Android Chrome) | Notificações, onboarding de instalação | Push real recebido no celular do Rossano (04/12/2026); falta iPhone instalado |

## Itens técnicos a confirmar na fonte oficial

Detalhe por modalidade em [regras-modalidades.md](regras-modalidades.md).

- Faixas de aposta (mínimo/máximo de números por modalidade), preços e faixas de premiação vigentes. As fixtures usam apenas a **estrutura do sorteio**; os nomes de faixa são aproximados.
- Lista oficial de times da Timemania (as fixtures usam "Clube Fictício nº N"; a fonte pública traz só o **nome** do time sorteado, que é guardado e exibido como veio).
- Dias e horários de sorteio por modalidade (as datas das fixtures são espaçadas artificialmente).
- Regras de Teimosinha e de concursos especiais.

## Decisões pendentes do proprietário

- Hospedagem: Vercel e Supabase `juntae-dev` em uso; decidir se haverá projetos separados de staging/produção.
- Texto final de termos e política de privacidade.
