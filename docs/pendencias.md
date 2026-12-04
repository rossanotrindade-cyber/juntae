# Pendências, gates e itens a confirmar

## Gates externos (bloqueiam só a integração afetada)

| Gate | Afeta | Situação |
|---|---|---|
| Busca INPI e domínio para "Juntaê" | Publicação comercial | Não iniciado (nome aprovado só como nome de trabalho) |
| Revisão jurídica: bolões, regras aplicáveis, dados, 18+ | Módulo comercial do Bolão, termos, privacidade | Não iniciado — flag `bolaoCommercial` desligada |
| Permissão documentada de uso da fonte oficial (loterias.caixa.gov.br) | Ingestão real de resultados | Não iniciado — só fixtures fictícias |
| Autorização escrita Perfect Pay (descrevendo o produto, inclusive bolões) | Checkout e webhook reais | Não iniciado — flag `realCheckout` desligada |
| Aprovação de política do provedor de OTP por WhatsApp (Twilio Verify recomendado) | Cadastro real | Não iniciado — flag `realOtp` desligada |
| Testes com comprovantes reais autorizados | OCR real | Não iniciado — flag `realOcr` desligada |
| Validação de push e instalação em aparelhos reais (iOS Safari, Android Chrome) | Notificações, onboarding de instalação | Testado só em emulação |

## Itens técnicos a confirmar na fonte oficial (antes da Fase B)

- Faixas de aposta (mínimo/máximo de números por modalidade), preços e faixas de premiação vigentes. As fixtures usam apenas a **estrutura do sorteio**; os nomes de faixa são aproximados.
- Lista oficial de times da Timemania (as fixtures usam "Clube Fictício nº N").
- Dias e horários de sorteio por modalidade (as datas das fixtures são espaçadas artificialmente).
- Regras de Teimosinha e de concursos especiais.

## Decisões pendentes do proprietário

- Hospedagem do ambiente de preview (Vercel) e criação dos projetos Supabase dev/staging/prod.
- Texto final de termos e política de privacidade.
