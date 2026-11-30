## 1. Resolução única de totais

- [x] 1.1 Criar `resolveVoteTotals(cards, voteTargets)` em `src/shared/retroLogic.ts` retornando `{ cardTotals, clusterTotals }`, conforme D1; verificar `npm run lint` passa
- [x] 1.2 Garantir que `cardTotals` mapeie cada card para seu total efetivo (total do grupo quando agrupado, próprio quando solto) e que `clusterTotals` mapeie id do grupo → total do grupo; verificar com teste unitário que um card membro recebe o total do grupo, não o próprio zero

## 2. Ordenação do board

- [x] 2.1 Alterar `sortCardsByPriority(cards, totals)` para ordenar pelo total efetivo (grupo quando agrupado), conforme D2; verificar que `npm run lint` aponta todos os chamadores a atualizar
- [x] 2.2 Atualizar os chamadores para passar os totais resolvidos; verificar que `npm run lint` e `npm test` passam

## 3. Export Markdown

- [x] 3.1 Reescrever a seção "Percepções Priorizadas" para montar tópicos unificados (grupo como item com membros aninhados, card solto como item próprio), conforme D3; verificar que a ordem é por total decrescente com `position` como desempate
- [x] 3.2 Passar os totais resolvidos de `SummaryStage` para `generateMarkdownReport`; verificar no navegador que um grupo com 1 voto aparece como `(1 voto) [Grupo Temático #1]` com os membros indentados, e não como `(0 votos)` por card

## 4. Gráfico de distribuição por coluna

- [x] 4.1 Adicionar prop opcional `voteTargets` em `ColumnDistributionChart` e somar votos de grupos + cards soltos quando `showVotes`, conforme D5; verificar que sem a prop o comportamento permanece o atual
- [x] 4.2 Passar `voteTargets` em `SummaryStage` e `VotingStage`; verificar no navegador que a coluna "O que foi bom" exibe 2v (1 do grupo + 1 do card solto), não 1v

## 5. Badge Arquiteto de Ideias

- [x] 5.1 Fazer `computeCooperativeBadges` considerar grupos como concorrentes ao prêmio, usando o total do grupo e o autor do primeiro card membro, conforme D4; verificar com teste unitário que um grupo mais votado vence um card solto com menos votos

## 6. Testes

- [x] 6.1 Adicionar testes de `resolveVoteTotals`: grupo com votos e membros zerados, card solto com votos, ambos presentes
- [x] 6.2 Adicionar testes do export: grupo aparece uma vez com total correto, membros aninhados, ordenação decrescente entre grupos e cards soltos
- [x] 6.3 Adicionar testes de ordenação com totais de grupo e do badge com grupo vencedor; verificar `npm test` passa

## 7. Validação final

- [x] 7.1 Executar `npm run lint`, `npm test` e `npm run build` e verificar que todos passam
- [x] 7.2 Validar na sala `sprint-b511403c` (ou réplica) que o export mostra o grupo com 1 voto e a coluna "O que foi bom" com 2 votos
- [x] 7.3 Confirmar que a etapa 5 (pauta filtrada) continua funcionando sem alteração