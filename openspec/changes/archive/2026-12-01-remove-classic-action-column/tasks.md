## 1. Remover a coluna do tema

- [x] 1.1 Em `src/shared/retroThemes.ts`, remover o objeto da coluna de id `action_plan` de `classic.columns`, deixando apenas `went_well` e `improve`; verificar com `grep -rn "action_plan" src/` que o id não aparece mais no código
- [x] 1.2 Confirmar que nenhum outro tema referencia `action_plan` e que `classic.columns.length === 2`; verificar com `npm run lint`

## 2. Layout do board para 2 colunas

- [x] 2.1 Em `src/components/BoardStage.tsx`, substituir a escolha binária de classe de grade por uma que trate 2, 3 e 4 colunas, com a variante de 2 colunas centralizada (largura limitada) conforme D3; verificar que o board de 4 colunas (deploy/rpg) e o de 3 colunas (f1) permanecem inalterados
- [x] 2.2 Validar no navegador que o tema Clássico Ágil exibe exatamente duas colunas lado a lado, sem célula vazia, em viewport larga e estreita

## 3. Testes

- [x] 3.1 Em `src/shared/retroThemes.test.ts`, relaxar a asserção de contagem de colunas de `3 || 4` para o intervalo `2..4`, mantendo a verificação de ids únicos; verificar que `npm test` passa
- [x] 3.2 Adicionar ou ajustar um teste que confirme que o tema `classic` tem exatamente 2 colunas e que `action_plan` não está entre os ids; verificar que `npm test` passa

## 4. Verificação final

- [x] 4.1 Executar `npm run lint`, `npm test` e `npm run build` e verificar que todos passam
- [x] 4.2 Validar no navegador o fluxo completo do tema Clássico Ágil: criação de sala, escrita nas duas colunas, agrupamento, votação, ação na Etapa 5 e exportação Markdown listando apenas as duas colunas
- [x] 4.3 Confirmar que uma sala histórica do tema classic (se existir) abre sem erro e que cards sem coluna correspondente não quebram a renderização