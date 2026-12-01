## Context

Ver `proposal.md` — Why. A definição das colunas vive em `src/shared/retroThemes.ts` (objeto `classic.columns`). Todos os consumidores derivam dessa estrutura e não têm conhecimento de colunas específicas:

| Consumidor | Como usa |
| :--- | :--- |
| `BoardStage.tsx:318` | `theme.columns.map(...)` para renderizar as colunas |
| `BoardStage.tsx:242` | Classe de grade escolhida por `columns.length` |
| `ThemeVisuals.tsx:304` | `theme.columns.map(...)` para o gráfico de distribuição |
| `RoomBrowser.tsx:274` | Lista `emoji + title` no seletor de temas |
| `VotingStage.tsx:121` / `ActionStage.tsx:222,285` | `theme.columns.find(...)` para exibir a coluna de um card/grupo |
| `retroLogic.ts:695` | Itera colunas para montar o relatório Markdown |

Nenhum deles assume o id `action_plan`, exceto a própria definição do tema. O id `action_plan` **não aparece em mais nenhum lugar do código** (verificado por busca textual), portanto a remoção é puramente de configuração.

## Goals / Non-Goals

**Goals:**
- Deixar o tema `classic` com 2 colunas, sem resíduos de `action_plan`.
- Fazer o board renderizar uma grade de 2 colunas correta, sem célula vazia.
- Manter a Etapa 5 (Ações) intacta — ela não depende de colunas do board.
- Garantir compatibilidade com cards históricos que eventualmente usem `action_plan`.

**Non-Goals:**
- Alterar a Etapa 5 ou o fluxo de criação de ações.
- Remover ou migrar dados históricos.
- Mexer em outros temas.

## Decisions

### D1 — Remover apenas a configuração da coluna, não adicionar "colunas opcionais"

**Decisão:** apagar o objeto da coluna `action_plan` de `classic.columns`.

**Por quê:** nenhum consumidor tem lógica condicional por coluna. Uma abstração de "coluna opcional" adicionaria complexidade sem uso, já que a decisão é estática e por tema.

**Alternativa descartada:** flag `hidden`/`optional` na coluna, renderizando condicionalmente. Rejeitada por criar um segundo caminho de renderização para um caso que é puramente de configuração.

### D2 — Relaxar a regra de contagem na spec em vez de contorná-la

**Decisão:** alterar o requisito de "exatamente três ou quatro colunas" para "entre duas e quatro colunas", e refletir isso no teste.

**Por quê:** a regra existe para garantir integridade estrutural do tema, não para proibir temas enxutos. Duas colunas é uma configuração legítima (Clássico Ágil é justamente o formato mais enxuto do catálogo). Manter a regra e ignorá-la no código criaria divergência entre spec e implementação.

**Alternativa descartada:** manter a regra e não mexer na spec. Rejeitada por deixar o teste e a spec contradizendo o código.

### D3 — Grade de 2 colunas dedicada, centralizada

**Decisão:** no `BoardStage`, escolher a classe de grade por faixa: 4 colunas → `xl:grid-cols-4`; 3 colunas → `md:grid-cols-3`; 2 colunas → `md:grid-cols-2` com `max-w` para centralizar.

**Por quê:** reaproveitar a classe de 3 colunas deixaria uma célula vazia e desalinharia os cards. Uma grade de 2 colunas com largura limitada mantém a legibilidade (cards não ficam esticados demais em telas ultrawide).

**Alternativa descartada:** manter `grid-cols-3` e deixar o vazio. Rejeitada por degradar a apresentação visual de um tema ativo.

### D4 — Compatibilidade com cards históricos

**Decisão:** não adicionar tratamento especial. Cards com `column_id = 'action_plan'` simplesmente não têm coluna correspondente no tema e, conforme a spec de identificadores estáveis, são renderizados sem quebrar (já é o comportamento atual para qualquer id desconhecido).

**Por quê:** verificado que **não existem** cards em `action_plan` em dev nem em produção. A regra existente já cobre o caso hipotético.

## Risks / Trade-offs

- **[Usuários perdem um lugar para escrever "sugestões de ação" na coleta]** → mitigado pelo fato de que a Etapa 5 continua sendo o local oficial para ações; a coluna era redundante. Comunicar na nota de release.
- **[Sessões antigas do tema classic com cards em `action_plan`]** → nenhum registro encontrado em dev/produção; e, se surgir, a renderização não quebra (spec de ids estáveis).
- **[Regra de 2 colunas afrouxar o padrão do catálogo]** → a spec continua limitando o teto em 4 e exige identificador estável por coluna, preservando a integridade.

## Migration Plan

Sem migração de dados. Deploy padrão (`script/release.sh --deploy`). Rollback = reverter o commit ou `deploy/rollback.sh`.

## Open Questions

Nenhuma.