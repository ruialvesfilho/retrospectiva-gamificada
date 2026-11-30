## Context

Ver `proposal.md` — Why. O que importa para o desenho:

O servidor já calcula os totais corretos por alvo de votação em `buildVoteTargets` (`server/services/roomService.ts`). Para um grupo, o total vem de `votos` onde `target_type = 'cluster'`; para um card solto, de `target_type = 'card'`. Esses totais já chegam ao cliente em `snapshot.voteTargets`, ordenados descendentemente por `voteCount`.

O problema é que o `ActionStage` **não usa** `voteTargets`. Ele reconstrói os totais a partir de `cards[].voteCount`, somando os membros de cada grupo. Como votos de grupo são gravados com `target_type = 'cluster'` e a subconsulta de `card.voteCount` filtra `target_type = 'card'`, todo card dentro de um grupo tem `voteCount = 0`.

Confirmado empiricamente (grupo com 2 votos → cards membros com `voteCount = 0`; soma dos membros = 0). Consequência: qualquer filtro baseado em `cards[].voteCount` esconderia exatamente os grupos mais votados — o oposto do objetivo.

O `snapshot.voteTargets` já é propagado para `VotingStage`, mas `App.tsx` não o repassa ao `ActionStage`.

## Goals / Non-Goals

**Goals:**

- Pauta do Plano de Ação derivada de uma única fonte de verdade: `voteTargets`.
- Regra de corte isolada em função pura, testável sem React.
- Lista e seletor sempre consistentes entre si.
- Corrigir a exibição do total de votos de grupos no `ActionStage`.

**Non-Goals:**

- Não alterar `sortCardsByPriority` (ordenação do board na etapa 5).
- Não alterar `ThemeVisuals` nem o export Markdown — defeitos relacionados, documentados na proposta, tratados separadamente.
- Não alterar o servidor, o schema ou os eventos WebSocket.
- Não esconder tópicos de outras etapas (board, votação) — o filtro é exclusivo do Plano de Ação.

## Decisions

### D1 — Fonte de verdade: `voteTargets`, não `cards[].voteCount`

**Decisão:** o `ActionStage` recebe `voteTargets` e filtra a partir dele.

**Por quê:** é o único lugar onde o total de votos de um grupo existe. Usar `cards[].voteCount` exigiria replicar a lógica de agregação no cliente e ainda assim não teria o dado — o voto de grupo não está em nenhum card.

**Alternativa descartada:** corrigir `card.voteCount` no SQL para herdar o total do grupo. Rejeitada porque mudaria o significado do campo (hoje é "votos neste card") e afetaria `sortCardsByPriority` e `ThemeVisuals` de forma não intencional, ampliando o escopo.

### D2 — Função pura `selectActionTopics`

**Decisão:** extrair a regra para `src/shared/retroLogic.ts`:

```ts
selectActionTopics(params: {
  cards: CardRecord[];
  clusters: ClusterRecord[];
  voteTargets: VoteTargetRecord[];
}): {
  clusters: Array<{ cluster: ClusterRecord; members: CardRecord[]; voteTotal: number }>;
  cards: CardRecord[];
  hasVotedTopics: boolean;
}
```

**Por quê:** a regra tem três casos de borda (corte por voto, soma por grupo, lista vazia) que merecem teste direto. `retroLogic.ts` já concentra a lógica pura do domínio e é o padrão do projeto (`computeThemeHookMetrics`, `sortCardsByPriority`).

**Alternativa descartada:** filtrar inline no componente. Rejeitada por não ser testável sem renderização e por duplicar a regra entre a lista e o dropdown.

### D3 — Grupo qualifica pelo próprio total, não pela soma dos cards

**Decisão:** `voteTotal` de um grupo vem de `voteTargets.find(t => t.type === 'cluster' && t.id === cluster.id)?.voteCount ?? 0`. O grupo entra se `voteTotal >= 1`.

**Por quê:** corresponde ao modelo de votação real (o grupo é o alvo) e ao requisito do spec.

**Caso de borda:** um grupo sem entrada em `voteTargets` (nenhum voto) é tratado como `0` e excluído. Um grupo com votos mas cujos cards têm `voteCount = 0` **entra** — é justamente o cenário que o bug atual quebra.

### D4 — Card membro de grupo não aparece como tópico individual

**Decisão:** cards com `clusterId` são representados pelo grupo; apenas cards sem `clusterId` disputam a lista individual.

**Por quê:** é o comportamento atual do `ActionStage` e reflete a regra de votação (card agrupado não é votável individualmente — `validateVoteTarget` lança "Vote no grupo ao qual o card pertence"). Manter evita regressão.

### D5 — Estado inicial de `linkedTopic`

**Decisão:** o estado inicial passa a derivar do conjunto **filtrado**: primeiro grupo qualificado, senão primeiro card solto qualificado, senão string vazia (ação geral da sprint).

**Por quê:** hoje o estado inicial usa `clusters[0]` sem filtro. Após o filtro, um grupo com zero votos não existe no `<select>`; manter o valor inicial apontando para ele produziria um `<select>` com valor inexistente (comportamento indefinido no React — o navegador cai na primeira opção, mas o estado e a UI divergem). Derivar do filtrado elimina a inconsistência.

**Alternativa descartada:** usar `useEffect` para corrigir o valor quando a lista muda. Rejeitada por introduzir um ciclo de render e por ser desnecessária — `voteTargets` já está no snapshot antes da montagem.

### D6 — Passar `voteTargets` via props

**Decisão:** `App.tsx` passa `voteTargets={snapshot.voteTargets}` ao `ActionStage`; a prop é obrigatória (`VoteTargetRecord[]`).

**Por quê:** segue o padrão existente (o `VotingStage` já recebe exatamente essa prop). Obrigatória evita um fallback silencioso que reintroduziria o bug.

### D7 — Mensagem de lista vazia

**Decisão:** quando nenhum tópico qualifica, exibir texto informando que nenhum tópico recebeu votos, mantendo o formulário com "Ação geral da sprint".

**Por quê:** o requisito do spec exige informar e manter a criação de ação sprint-wide. Evita que a tela pareça quebrada.

## Risks / Trade-offs

**[Grupos votados podem desaparecer se `voteTargets` não for propagado corretamente]** → A prop é obrigatória no TypeScript; `npm run lint` (`tsc --noEmit`) falha se `App.tsx` não a passar. Teste manual no navegador em etapa 5.

**[Facilitador pode querer discutir um tópico não votado]** → Trade-off aceito por decisão do produto. A ação sprint-wide continua disponível. Se necessário no futuro, um toggle "mostrar todos" resolveria sem mudar o modelo de dados.

**[Dados legados com votos em cards que hoje pertencem a grupos]** → `invalidateVotesForTargets` já limpa votos afetados quando a composição do grupo muda. `buildVoteTargets` conta por `target_type`, então votos órfãos em cards agrupados não são contados no grupo nem no card. Comportamento consistente com o spec existente ("Existing card votes belong to the same group").

**[Divergência visual entre o número na pauta e o board]** → A pauta mostrará o total correto do grupo enquanto o board (`sortCardsByPriority`) continua com o comportamento antigo. É uma inconsistência visível, porém **pré-existente** e fora do escopo; documentada na proposta para tratamento posterior.

## Migration Plan

Sem migração de dados. Deploy é apenas frontend (`vite build`). Rollback: reverter o commit — nenhum estado persistido depende da mudança.

## Open Questions

Nenhuma. As três ambiguidades de produto (corte exato, soma por grupo, filtro do dropdown) foram resolvidas com o solicitante antes da proposta.