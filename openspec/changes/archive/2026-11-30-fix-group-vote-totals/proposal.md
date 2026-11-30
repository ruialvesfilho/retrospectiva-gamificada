## Why

Votos em um grupo são gravados com `target_type = 'cluster'`, mas a consulta que popula `card.voteCount` filtra `target_type = 'card'`. Consequência: **todo card dentro de um grupo tem `voteCount = 0`, permanentemente**.

Isso faz o resumo da retrospectiva reportar totais errados. Confirmado em produção local com a sala `sprint-b511403c`: o grupo "Grupo Temático #1" recebeu 1 voto, mas seus cards "aaa" e "bbb" são exibidos como `(0 votos)` no export Markdown, e a coluna "O que foi bom" aparece com 1 voto quando o total real é 2.

O total correto do grupo só existe em `snapshot.voteTargets`, calculado por `buildVoteTargets`. A etapa de Plano de Ação já foi corrigida para usar essa fonte; as demais superfícies continuam lendo o valor quebrado.

## What Changes

- **Export Markdown (`generateMarkdownReport`)**: "Percepções Priorizadas" passa a exibir **uma linha por grupo** com o total de votos do grupo, listando os cards membros como sub-itens indentados. Cards soltos continuam em uma linha cada. Grupos e cards são ordenados por total de votos, decrescente.
- **Gráfico "Distribuição por Coluna" (`ColumnDistributionChart` com `showVotes`)**: o total de votos por coluna passa a somar votos de cards soltos + votos dos grupos cujos membros pertencem àquela coluna.
- **Badge "Arquiteto de Ideias" (`computeCooperativeBadges`)**: passa a considerar grupos como concorrentes ao prêmio, usando o total de votos do grupo e o autor do primeiro card membro como referência.
- **Ordenação do board (`sortCardsByPriority`)**: cards em grupo passam a ser ordenados pelo total de votos do grupo, em vez de caírem no fim por `voteCount = 0`.
- Para permitir isso sem duplicar lógica, a resolução de votos passa a ter uma função única compartilhada que mapeia `voteTargets` para um total por card **e** por grupo.

## Capabilities

### New Capabilities

Nenhuma.

### Modified Capabilities

- `retrospective-workflow`: o requisito "Voting results are prioritized" passa a exigir que todo resumo e exportação reportem o total de votos de um grupo como o total do próprio grupo, e não como a soma de votos dos seus cards membros.

## Impact

**Lógica compartilhada**

- `src/shared/retroLogic.ts` — nova função `resolveVoteTotals(cards, voteTargets)`; `sortCardsByPriority`, `computeCooperativeBadges` e `generateMarkdownReport` passam a receber/usar os totais resolvidos.

**Componentes**

- `src/components/ThemeVisuals.tsx` — `ColumnDistributionChart` aceita `voteTargets` e soma por grupo + card solto.
- `src/components/SummaryStage.tsx` — passa `voteTargets` ao relatório e ao gráfico.
- `src/components/VotingStage.tsx` — passa `voteTargets` ao gráfico.
- `src/components/BoardStage.tsx` — passa `voteTargets` ao gráfico (quando `showVotes`).

**Testes**

- `src/shared/retroLogic.test.ts` — casos para totais de grupo no export, ordenação e badge.

**Sem impacto** em banco, schema, eventos WebSocket ou no filtro da pauta (já implementado e correto).

**Compatibilidade**: `sortCardsByPriority` passa a exigir os totais resolvidos. Chamadas existentes são atualizadas; não há API pública externa.