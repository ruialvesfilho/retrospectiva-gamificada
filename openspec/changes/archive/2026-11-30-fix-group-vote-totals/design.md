## Context

Ver `proposal.md` — Why.

O modelo de votação grava votos contra o **alvo**: `target_type = 'cluster'` para grupos, `target_type = 'card'` para cards soltos. A consulta em `roomService.ts` que preenche `card.voteCount` filtra apenas `target_type = 'card'`, então cards membros sempre leem zero. O agregado real está em `snapshot.voteTargets`, produzido por `buildVoteTargets`.

Quatro superfícies consomem `card.voteCount` diretamente:

| Superfície | Função/Componente | Sintoma |
|---|---|---|
| Export Markdown | `generateMarkdownReport` | `(0 votos) [Grupo] aaa` |
| Gráfico por coluna | `ColumnDistributionChart` | coluna com 1v em vez de 2v |
| Badge Arquiteto | `computeCooperativeBadges` | vencedor por desempate arbitrário |
| Ordem do board | `sortCardsByPriority` | membros de grupo sempre por último |

A etapa de Plano de Ação já usa `voteTargets` via `selectActionTopics` e está correta — serve de referência de padrão.

## Goals / Non-Goals

**Goals:**

- Uma única fonte de resolução de totais, usada por todas as superfícies.
- Export com grupo como tópico único, membros aninhados.
- Nenhuma superfície exibindo zero para um grupo votado.

**Non-Goals:**

- Não alterar o schema, a consulta SQL de `card.voteCount`, ou o modelo de votação.
- Não alterar o filtro da pauta do Plano de Ação (já correto).
- Não alterar o significado persistido de `voteCount` no banco.

## Decisions

### D1 — Resolver totais na camada de lógica, não no SQL

**Decisão:** criar `resolveVoteTotals(cards, voteTargets)` em `retroLogic.ts`, retornando dois mapas: `cardTotals: Map<string, number>` (total efetivo de **cada** card: o do grupo quando agrupado, o próprio quando solto) e `clusterTotals: Map<string, number>` (total por grupo).

**Por quê:** alterar o SQL faria `card.voteCount` herdar o total do grupo, mudando o significado do campo em todo o sistema, incluindo `selectActionTopics` e a validação de votação. Resolver na lógica mantém o banco como está e concentra a regra em um ponto testável.

**Alternativa descartada:** subconsulta SQL que soma votos do cluster. Rejeitada por propagar um valor ambíguo (o card teria votos que não são dele) e por acoplar apresentação ao schema.

### D2 — `sortCardsByPriority` passa a receber os totais

**Decisão:** nova assinatura `sortCardsByPriority(cards, totals)` onde `totals` fornece o total efetivo de cada card (o do grupo quando agrupado).

**Por quê:** é o único jeito de ordenar membros de grupo pelo total do grupo sem reescrever `voteCount`. Os chamadores passam o resultado de `resolveVoteTotals`.

**Alternativa descartada:** manter assinatura e criar `sortCardsByPriorityWithTotals`. Rejeitada por deixar duas funções quase idênticas e convidar ao uso da versão errada.

### D3 — Export: grupo como tópico, membros aninhados

**Decisão:** em "Percepções Priorizadas", montar uma lista unificada de tópicos por coluna: cada grupo vira um item `- (N votos) [Título]`, com os membros em sub-itens indentados; cada card solto vira `- (N votos) conteúdo`. Ordenar por total decrescente, com `position` como desempate.

**Por quê:** evita repetir o mesmo voto em cada card membro (o que inflaria a leitura) e deixa explícito que o voto é do grupo. É o formato que o solicitante escolheu.

### D4 — Badge Arquiteto: grupo concorre ao prêmio

**Decisão:** construir a lista de concorrentes a partir dos tópicos resolvidos (grupos com seu total, cards soltos com o seu). Para um grupo vencedor, atribuir o badge ao autor do primeiro card membro por `position`, com o rótulo do grupo como contexto.

**Por quê:** sem isso, um grupo mais votado nunca ganha o prêmio, e o badge premia um card de 1 voto enquanto existe um grupo com 3. O autor do primeiro membro é a referência mais estável disponível — o modelo não guarda "autor do grupo".

**Risco aceito:** o autor do primeiro membro pode não ser quem criou o grupo. Documentado como limitação; corrigir exigiria persistir o autor do cluster.

### D5 — `ColumnDistributionChart` recebe `voteTargets`

**Decisão:** prop opcional `voteTargets?: VoteTargetRecord[]`. Quando presente e `showVotes`, somar por grupo + cards soltos; quando ausente, comportamento atual.

**Por quê:** o componente é usado em `BoardStage` com `showVotes={false}` (não precisa), `VotingStage` e `SummaryStage` com `showVotes={true}`. Prop opcional evita quebrar o uso sem votos.

**Alternativa descartada:** prop obrigatória. Rejeitada porque `BoardStage` na etapa 3 não tem votos para exibir e seria forçado a passar dados irrelevantes.

## Risks / Trade-offs

**[Alterar `sortCardsByPriority` quebra chamadores existentes]** → `tsc --noEmit` falha em todos os pontos; atualização é mecânica e verificável pelo lint.

**[Duas fontes de verdade se alguém voltar a usar `card.voteCount`]** → `resolveVoteTotals` é o único caminho documentado; testes cobrem o cenário grupo-com-votos/cards-zerados, que falha se alguém regredir.

**[Autor do badge pode não ser o criador do grupo]** → Limitação aceita (D4). Alternativa seria persistir `created_by` do cluster no prêmio, fora do escopo.

**[Export muda de formato e pode quebrar expectativa de quem já usa]** → Mudança é correção de dado incorreto; formato anterior reportava zero para grupos votados, portanto não havia contrato confiável a preservar.

## Migration Plan

Apenas frontend. Sem migração de dados. Rollback: reverter o commit. Nenhum estado persistido depende da mudança.

## Open Questions

Nenhuma. As três decisões de produto (formato do grupo no export, escopo das 4 superfícies, registro como change) foram confirmadas com o solicitante.