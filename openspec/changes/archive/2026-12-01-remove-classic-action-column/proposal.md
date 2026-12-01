## Why

O tema **📋 Clássico Ágil** expõe três colunas de board: `🟢 O que foi bom`, `🟡 O que pode melhorar` e `🎯 Plano de ação`. A terceira coluna é redundante: o plano de ação já é construído na **Etapa 5 (Ações)**, com tópicos priorizados, responsáveis, prazo e vínculo a card/grupo. Manter uma coluna de "sugestões de ação" durante a coleta de percepções duplica o conceito e desvia a escrita do participante do que realmente importa (observações sobre a sprint), além de inflar o board com um espaço que costuma ficar vazio.

## What Changes

- Remove a coluna `🎯 Plano de ação` (id `action_plan`) do tema `classic`, deixando-o com **2 colunas**: `🟢 O que foi bom` e `🟡 O que pode melhorar`.
- **BREAKING (spec)**: relaxa a regra do catálogo de temas de "exatamente três ou quatro colunas" para "duas a quatro colunas", permitindo temas mais enxutos.
- Ajusta o layout do board para renderizar uma **grade de 2 colunas centralizada** quando o tema tiver 2 colunas, em vez de reutilizar a grade de 3 e deixar uma célula vazia.
- **Não** altera a Etapa 5 (Discussão & Plano de Ação): a criação de ações continua disponível e inalterada.
- **Não** remove dados: não existem cards persistidos na coluna `action_plan` (verificado em dev e em produção). Cards históricos com `column_id = 'action_plan'`, se algum dia existirem, continuam sendo renderizados sem quebrar (comportamento já garantido pela spec de identificadores estáveis).

## Capabilities

### New Capabilities

Nenhuma capability nova.

### Modified Capabilities

- `theme-catalog`: a exigência de contagem de colunas passa de "exatamente três ou quatro" para "duas a quatro", e o layout do board passa a cobrir explicitamente o caso de duas colunas.

## Impact

- `src/shared/retroThemes.ts` — remoção do objeto da coluna `action_plan` em `classic`.
- `src/components/BoardStage.tsx` — classe de grade passa a considerar 2, 3 e 4 colunas.
- `src/shared/retroThemes.test.ts` — asserção de contagem de colunas relaxada para 2-4.
- `openspec/specs/theme-catalog/spec.md` — requisito de identidade do tema e scenario de layout atualizados.
- Sem alterações em `server/`, `database.ts` ou no contrato de `RoomSummary`/`RoomSnapshot`.
- Sem migração de banco de dados (nenhum card em `action_plan`).