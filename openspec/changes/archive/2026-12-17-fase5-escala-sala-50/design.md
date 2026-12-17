## Context

See proposal.md - Why (medições e gargalos). Pontos atuais no código (verificados):

- `server/wsManager.ts`: `broadcastRoomSnapshot` faz loop sequencial `await getRoomSnapshot(roomId, client.user.email)` por cliente. Cada snapshot custa ~9–11 consultas (`roomService.getRoomSnapshot`: sala, participantes, kudos, clusters, cards com subconsultas correlacionadas de voto, alvos de voto nas etapas ≥4, votos usados, plano de ação, roti, power-ups). Benchmark local 50 participantes/~150 cards: ~6 ms/snapshot, **~280 ms e ~2,8 MB por broadcast**.
- `presence:status` (a cada tecla, via `BoardStage.onChange` → `App.onStatusChange`) executa `setParticipantStatus` + `broadcastRoomSnapshot` completos.
- `src/hooks/useRetroSocket.ts` aplica qualquer `room:state` recebido sem número de revisão (última mensagem que chega vence, inclusive fora de ordem).
- Pool PG: `max: 10` conexões — com 500 consultas por broadcast, qualquer rajada serializa na fila do pool.
- Produção: 4 vCPU / 8 GB / processo único Node; nginx com `proxy_read_timeout 60s` e heartbeat de 20 s do cliente (OK). 50 conexões WS são triviais; o gargalo é CPU/IO de montagem e egresso por evento.

## Goals / Non-Goals

**Goals:**

- Sala única com ~50 simultâneos utilizável nos picos (escrita, agrupamento, votação), validada por ensaio de carga local com 50 clientes simulados.
- Zero mudança de comportamento visível: etapa de escrita continua ocultando cards alheios, votos continuam individuais, presença continua em tempo real.

**Non-Goals:**

- Protocolo de deltas incrementais, cache persistido de snapshot, múltiplas instâncias/Redis, limite de participantes, mudanças de UI.

## Decisions

### D1. Presença vira evento leve, deduplicado nas duas pontas

- Novo evento servidor→cliente `presence:updated { email, status }`; o cliente funde no `snapshot.participants` local (map por email), sem tocar no resto do estado.
- Servidor: `setParticipantStatus` passa a update condicional (`... AND status <> $novo`) retornando se houve mudança; sem mudança, nenhuma propagação. Com mudança, o `wsManager` emite só o evento leve — nunca snapshot — para `presence:status`.
- Cliente: `useRetroSocket`/`BoardStage` mantêm o último status enviado por sala e só transmitem na transição (corta ~todas as teclas na origem; o servidor continua sendo a guarda).
- Quem conecta recebe os status no snapshot inicial, como hoje (sem regressão para quem entra no meio).

### D2. Snapshot montado uma vez: base única + derivação por espectador em memória

Refatorar `getRoomSnapshot` em duas partes:

- **Montagem base** (uma por distribuição): busca sala, participantes, kudos, clusters, cards (com `vote_count` agregado, **sem** a subconsulta `user_voted` por espectador), a lista de votos da sala (voto × eleitor, um `SELECT` só), plano de ação, roti e power-ups.
- **Derivação por espectador** (pura, em memória): `userVoted` por card a partir do conjunto de votos do espectador, `usedVotes` por contagem filtrada, alvos de voto (etapas ≥4) a partir dos votos já buscados, ordenação por prioridade e `redactBoardForUser` (etapa 2) como hoje.

`getRoomSnapshot(roomId, viewerEmail)` atual passa a ser `deriveViewer(base, viewerEmail)` sobre a montagem base — API pública preservada para HTTP/testes. `broadcastRoomSnapshot` monta a base uma vez e, por cliente, deriva + serializa (objetos de card compartilhados quando o espectador não altera o campo; novos objetos só onde há patch, como a redação já faz).

Resultado esperado: custo por broadcast ≈ 1 montagem (~10 consultas, ~6–15 ms) + 50 derivações/serializações em memória, contra ~500 consultas e ~280 ms hoje.

### D3. Coalescência por sala com revisão monotônica

- `wsManager` mantém por sala: `revision` (contador), `dirty` e um agendador. Toda mutação que hoje chama `broadcastRoomSnapshot` passa a `scheduleRoomBroadcast(roomId)`: incrementa a revisão, marca dirty e agenda flush em ~100 ms (trailing). Se já houver flush em andamento, ao concluir ele reprograma outro se `dirty` persistir (nunca duas montagens simultâneas da mesma sala).
- O payload `room:state` ganha `revision` (aditivo; `RoomSnapshot` pode ignorar no HTTP, onde a revisão é a atual da sala ou ausente). O cliente guarda a última revisão aplicada e **ignora** snapshots com revisão menor ou igual.
- Eventos discretos imediatos continuam imediatos (`room:closed`, `boss:defeated`, `kudos:added`, alertas de timer) — só o snapshot completo é coalescido. Na prática o atraso extra máximo é ~100 ms, imperceptível nas etapas.

### D4. Ensaio de carga local como critério de aceite (não vai para CI/produção)

Script local (dev, fora da suíte) que: sobe o servidor dev, conecta 50 clientes WS com tickets reais, executa rajadas cronometradas (transições de presença de 20 clientes; criação de ~100 cards; ~120 votos), mede por cliente o tempo entre enviar a ação e receber o estado que a reflete, e verifica convergência final (mesmos totais em 2+ clientes amostrados) e zero desconexões. Critérios: **p95 < 1 s** em todas as rajadas; nenhuma montagem de snapshot por tecla (presença); processo estável ao fim das rajadas. Números antes/depois registrados ao concluir a tarefa (baseline já medido: 280 ms/evento isolado).

### D5. O que fica como está

- Formato do snapshot e das telas; reconexão/heartbeat; tickets WS; pool `max: 10` (suficiente com ~10 consultas por broadcast); processo único; timeouts do nginx. Participantes continuam persistidos no banco (presença é efêmera, mas manter a escrita condicional custa 0 quando não muda).

## Risks / Trade-offs

- **Derivação divergir do comportamento atual** (votos em cluster na etapa ≥4, redação) → mitigação: testes de equivalência comparando `deriveViewer(base, email)` com o resultado do `getRoomSnapshot` atual sobre fixtures cobrindo etapas 2 (redação), 4 (alvos) e 5 (ordenação), antes de trocar o broadcast.
- **Presença perdida por cliente que ignora o evento leve** (versão antiga em cache) → cliente e servidor atualizam juntos no mesmo deploy; snapshot periódico das demais ações reconcilia o estado de qualquer forma.
- **Coalescência mascarar travamento do flush** → flush com `try/finally` limpando o estado e log de erro; revisão só avança em flush concluído.
- **Egresso residual do snapshot completo** (~56 KB × clientes por distribuição) → com coalescência, rajadas viram 1 distribuição; aceitável na v1 (centenas de KB por rajada). Delta incremental fica como evolução futura documentada.

## Migration Plan

Sem migration e sem mudança de dados: deploy aditivo de backend+frontend juntos (protocolo de sala é interno). Sequência: presença leve → snapshot único + equivalência → coalescência/revisão → ensaio 50 clientes → gates → deploy (autorização separada) → smoke somente-leitura + sala-piloto recomendada com ~15–20 pessoas antes da sessão da tribo. Rollback: release anterior mantém protocolo fechado anterior (cliente e servidor voltam juntos).
