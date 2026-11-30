## 1. Lógica pura de seleção

- [x] 1.1 Criar `selectActionTopics` em `src/shared/retroLogic.ts` recebendo `{ cards, clusters, voteTargets }` e retornando `{ clusters, cards, hasVotedTopics }`, conforme D2 do design; verificar que `npm run lint` (`tsc --noEmit`) passa sem erros
- [x] 1.2 Implementar o corte `voteCount >= 1` para cards soltos e para grupos (total vindo de `voteTargets` com `type === 'cluster'`), retornando `hasVotedTopics = false` quando nada qualifica; verificar com testes unitários que um grupo com 2 votos e cards membros com `voteCount = 0` **entra** na seleção
- [x] 1.3 Garantir que cards com `clusterId` não apareçam na lista individual (são representados pelo grupo) e que grupos sem entrada em `voteTargets` sejam excluídos; verificar que os testes cobrem ambos os casos

## 2. Testes da lógica pura

- [x] 2.1 Adicionar casos em `src/shared/retroLogic.test.ts` para: card com 0 votos excluído, card com 1 voto incluído, card com 2 votos incluído; verificar `npm test` passa
- [x] 2.2 Adicionar casos para grupos: grupo votado com cards membros zerados incluído com `voteTotal` correto, grupo sem votos excluído, soma dos votos não usada como critério; verificar `npm test` passa
- [x] 2.3 Adicionar caso de lista vazia (`hasVotedTopics === false`) quando nenhum tópico recebeu voto; verificar `npm test` passa

## 3. Integração no ActionStage

- [x] 3.1 Adicionar prop obrigatória `voteTargets: VoteTargetRecord[]` em `ActionStageProps` e repassar `voteTargets={snapshot.voteTargets}` em `src/App.tsx`; verificar que `npm run lint` falha se a prop for omitida e passa quando presente
- [x] 3.2 Substituir o cálculo local de `groupedClusters`/`ungroupedCards` pela chamada a `selectActionTopics`, usando o `voteTotal` retornado em vez da soma de `card.voteCount`; verificar no navegador que um grupo com 2 votos exibe "2 votos" (não "0 votos")
- [x] 3.3 Aplicar o mesmo conjunto filtrado ao dropdown "Tópico vinculado", mantendo o `<optgroup>` de grupos e o de cards individuais; verificar que tópicos sem voto não aparecem em nenhuma das listas
- [x] 3.4 Derivar o estado inicial de `linkedTopic` do conjunto filtrado (primeiro grupo qualificado → primeiro card qualificado → `''`), conforme D5; verificar no navegador que o select abre com uma opção válida ou em "Ação geral da sprint"

## 4. Estado vazio

- [x] 4.1 Exibir mensagem informando que nenhum tópico recebeu votos quando `hasVotedTopics === false`, mantendo a seção renderizada; verificar no navegador com uma sala onde ninguém votou
- [x] 4.2 Confirmar que o formulário de ação continua funcional com "Ação geral da sprint" nesse estado; verificar criando uma ação sprint-wide no navegador

## 5. Validação final

- [x] 5.1 Executar `npm run lint` e `npm test` e verificar que ambos passam (esperado: 40 testes anteriores + novos)
- [x] 5.2 Executar `npm run build` e verificar que o bundle é gerado sem erro
- [x] 5.3 Validar manualmente no navegador o fluxo completo: criar sala, cards com e sem votos, avançar para etapa 5, conferir lista, dropdown, totais de grupo e criação de ação vinculada
- [x] 5.4 Validar que as etapas 2, 3 e 4 (board, agrupamento, votação) não mudaram de comportamento, confirmando que o filtro é exclusivo da etapa 5