## Why

Hoje a etapa de Plano de Ação lista **todos** os cards e grupos da sala, incluindo tópicos que ninguém votou. Isso dilui a pauta: o facilitador precisa reescanear itens irrelevantes para encontrar o que o time realmente elegeu como prioridade. A votação já existe e produz um ranking — mas esse sinal é descartado na hora de montar a pauta.

## What Changes

- A lista **"Tópicos Priorizados por Votos"** passa a exibir apenas tópicos com **pelo menos 1 voto** (`voteCount >= 1`). Tópicos com zero votos deixam de aparecer.
- O dropdown **"Tópico vinculado"** do formulário de ação usa o mesmo conjunto filtrado, mantendo lista e seletor consistentes.
- Grupos são avaliados pela **soma dos votos dos seus cards**, não pelo voto individual de cada card.
- Quando nenhum tópico atinge o corte, a seção exibe uma mensagem explicativa e o formulário permanece utilizável com a opção "Ação geral da sprint".
- **Correção de defeito pré-existente (necessária para esta feature):** o `ActionStage` calcula o total de votos de um grupo somando `card.voteCount` dos membros. Como votos de grupo são gravados em `votos.target_type = 'cluster'`, cada card membro tem `voteCount = 0`. Resultado: um grupo com 2 votos é exibido como **"0 votos"**. Confirmado empiricamente. Sem corrigir isso, o filtro esconderia justamente os grupos votados.

## Capabilities

### New Capabilities

Nenhuma.

### Modified Capabilities

- `retrospective-workflow`: o requisito "Discuss and create actions against grouped topics" passa a exigir que a pauta do Plano de Ação inclua apenas tópicos com ao menos 1 voto, e que o total de votos de um grupo reflita os votos do grupo.

## Impact

**Frontend**

- `src/components/ActionStage.tsx` — filtro da lista e do dropdown; correção do total de votos por grupo; estado inicial de `linkedTopic` e mensagem de lista vazia.
- `src/App.tsx` — passa `snapshot.voteTargets` ao `ActionStage` (fonte de verdade dos totais por grupo).
- `src/shared/retroLogic.ts` — nova função pura `selectActionTopics(...)` para isolar e testar a regra de corte.

**Testes**

- `src/shared/retroLogic.test.ts` — casos da função de seleção (corte, soma por grupo, lista vazia).
- `src/shared/retroThemes.test.ts` / `server/services/retroFlow.test.ts` — sem alteração de contrato esperada.

**Fora de escopo (defeitos relacionados, documentados)**

- `sortCardsByPriority` ordena cards agrupados por `position` porque todos têm `voteCount = 0`. Não afeta a pauta (que é ordenada por `voteTargets`), mas distorce a ordem do board na etapa 5.
- `ThemeVisuals.tsx` (hook metrics) e o export Markdown em `retroLogic.ts` somam `card.voteCount`, exibindo zero para grupos votados.

**Sem impacto** em banco de dados, schema, API WebSocket ou eventos. A mudança é de apresentação sobre dados já disponíveis no snapshot.