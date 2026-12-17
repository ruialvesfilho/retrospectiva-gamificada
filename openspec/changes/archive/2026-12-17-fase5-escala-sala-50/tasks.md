## 0. Baseline e equivalência (rede de segurança)

- [x] 0.1 Refatorar `getRoomSnapshot` em montagem base única + derivação por espectador em memória (D2 do design): buscar votos da sala uma vez (eleitor × alvo), remover a subconsulta `user_voted` por espectador, derivar `userVoted`/`usedVotes`/alvos de voto/redação a partir dos dados já buscados. Manter a assinatura pública atual.
- [x] 0.2 Testes de equivalência derive-vs-legado sobre fixtures das etapas 2 (redação por autor), 4 (votos em cluster como tópico) e 5 (ordenação por prioridade), garantindo snapshots idênticos ao comportamento atual antes de qualquer mudança no broadcast; suíte completa verde nessa etapa.

## 1. Presença leve e deduplicada

- [x] 1.1 Servidor: `setParticipantStatus` vira update condicional (sem mudança de status, nenhuma escrita); `presence:status` no `wsManager` emite apenas o evento leve `presence:updated { email, status }` — nunca snapshot completo.
- [x] 1.2 Cliente: `useRetroSocket` funde `presence:updated` no `snapshot.participants` local; `BoardStage`/`App` enviam presença somente na transição de status (dedupe do último valor enviado por sala).
- [x] 1.3 Teste/verificação: digitar um card não gera snapshot completo (contagem de `room:state` recebidos por outro cliente durante digitação de 30+ teclas = 0); indicador "digitando" continua aparecendo e sumindo nas transições.

## 2. Snapshot único por broadcast

- [x] 2.1 `broadcastRoomSnapshot` monta a base uma vez por distribuição e deriva/serializa por cliente em memória (D2), eliminando o loop de `getRoomSnapshot` por espectador; manter os demais eventos discretos (`room:closed`, alertas, kudos, boss) como hoje.
- [x] 2.2 Verificação: mesma sala atualizada com 2+ clientes visualmente consistentes (autor vê o próprio card na escrita, os demais veem oculto; votos de cada um marcados corretamente).

## 3. Coalescência de rajadas com revisão

- [x] 3.1 Agendador por sala no `wsManager` (D3): `scheduleRoomBroadcast` com janela trailing de ~100 ms, guarda de flush em andamento, `revision` monotônica no payload `room:state`; trocar as chamadas atuais de broadcast de snapshot pelo agendador, mantendo eventos discretos imediatos.
- [x] 3.2 Cliente: aplicar `room:state` somente se `revision` for maior que a última aplicada; cobrir com teste unitário do reducer/hook quando aplicável e verificação manual de rajada (muitos votos em poucos segundos convergem sem piscar estado velho).

## 4. Ensaio de carga — 50 clientes simulados (critério de aceite)

- [x] 4.1 Script local de ensaio (ambiente dev, fora de CI/produção): 50 clientes WS com tickets reais executam rajadas cronometradas de presença (20 clientes), criação de ~100 cards e ~120 votos; medir tempo de propagação por ação.
- [x] 4.2 Registrar antes/depois e validar os critérios do design D4: p95 de propagação < 1 s nas três rajadas, zero desconexões, estado final idêntico entre clientes amostrados, e nenhuma fila residual ao fim (etapa seguinte distribui na hora). Corrigir desvios dentro do escopo D1–D3 antes de seguir.

## 5. Regressão e gates

- [x] 5.1 Exercício em navegador com mock dev: retro completa em sala pequena (escrita com redação, agrupamento, votação com totais em cluster, discussão/ações, encerramento) conferindo que nenhuma tela mudou de comportamento.
- [x] 5.2 Rodar `npm run lint`, `npm test` (suíte atual + equivalência/coalescência) e `npm run build`; tudo verde, sem regressões.

## 6. Publicação (autorização separada)

- [x] 6.1 Publicar com `./script/release.sh "..." --deploy` (**somente mediante autorização explícita do operador**); sem migration. Verificar health interno/público.
- [x] 6.2 Smoke somente-leitura em produção (health + contagens inalteradas) e recomendação operacional registrada: sala-piloto com ~15–20 pessoas antes da sessão da tribo, observando os primeiros minutos. Sincronizar `tasks.md` no git ao concluir.
  - Registro 6.2 (2026-12-17): release `20261217T161704Z` (commit `7143fb0`), health interno/público OK, contagens inalteradas (salas=1, users=2, persons=7). Recomendação: antes da sessão da tribo (~50 pessoas), rodar uma sala-piloto com ~15–20 pessoas e observar os primeiros minutos.
