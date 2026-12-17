## Why

O app vai ser usado pela primeira vez com uma tribo inteira (~50 pessoas) numa retrospectiva. Medição local controlada (50 participantes, ~150 cards, banco de dev) mostrou que a sincronização atual não escala para esse tamanho:

- Cada atualização de sala reconstrói o snapshot completo **uma vez por espectador** (`broadcastRoomSnapshot` chama `getRoomSnapshot` em loop sequencial): ~9–11 consultas ao banco × 50 clientes ≈ **500 consultas por evento**, ~280 ms de trabalho sequencial e ~2,8 MB de payloads (56 KB × 50) **por broadcast**.
- Pior: o indicador "digitando" dispara `presence:status` **a cada tecla** no campo de card, e o servidor responde com escrita no banco + broadcast completo para todos. Uma pessoa digitando já gera ~1,4 s de trabalho de broadcast por segundo; dezenas digitando ao mesmo tempo saturam o pool de conexões (max 10), atrasam cards/votos por segundos e podem entregar snapshots fora de ordem.

O hardware não é o problema (produção: 4 vCPU/8 GB ociosos; 50 conexões WebSocket são triviais). É o algoritmo de distribuição. Sem correção, a prova de fogo com 50 simultâneos numa sala única tende a degradar justamente nos picos (escrita e votação); com salas pequenas por squad (~10) funciona, mas a tribo quer a sessão conjunta.

## What Changes

Três otimizações localizadas na sincronização em tempo real, sem mudar comportamento visível do produto:

1. **Presença leve e deduplicada**: mudança de status (`typing`/`ready`/`idle`) deixa de disparar snapshot completo. O servidor só propaga quando o status realmente muda (update condicional) via evento leve de presença; o cliente funde esse evento no estado local e também deixa de reenviar o mesmo status repetidamente. O indicador "digitando" continua funcionando.
2. **Snapshot único por broadcast**: os dados da sala são montados **uma vez** por distribuição; os campos que dependem do espectador (meus votos, meus votos usados, ocultação dos cards alheios na etapa de escrita) são derivados em memória dessa montagem única, sem consultas extras por cliente.
3. **Coalescência de rajadas**: alterações quase simultâneas na mesma sala são agrupadas numa janela curta (~100 ms) e distribuídas uma única vez ao final, com número de revisão monotônico por sala para nenhum cliente aplicar snapshot antigo por cima de um novo.

Critério de aceite mensurável: ensaio de carga local com **50 clientes WebSocket simulados** (rajadas de presença, criação de cards e votação) demonstrando propagação p95 < 1 s, zero desconexões e estado final consistente entre clientes — contra os ~280 ms/evento isolado (e rajadas degradantes) medidos hoje.

### Non-goals

- Reescrever o protocolo de sincronização para deltas incrementais (diffs por entidade) — o snapshot completo continua existindo; só deixa de ser reconstruído por cliente e por tecla.
- Escala horizontal/múltiplas instâncias (Redis, sticky sessions): processo único continua atendendo 50 simultâneos com folga após a correção.
- Limite de participantes por sala ou novas regras de produto.
- Mudanças visuais ou de fluxo das etapas.

## Capabilities

### New Capabilities

- Nenhuma.

### Modified Capabilities

- `retrospective-workflow`: atualização em tempo real de salas grandes — presença sem snapshot completo, uma montagem de dados por distribuição, rajadas coalescidas com revisão monotônica e uso utilizável com ~50 participantes simultâneos.

## Impact

- **Backend**: `server/wsManager.ts` (dedupe + evento leve de presença + coalescência/revisão), `server/services/roomService.ts` (montagem base do snapshot + derivação por espectador em memória) e ajustes em `setParticipantStatus` (update condicional). Sem migration, sem novas tabelas.
- **Frontend**: `src/hooks/useRetroSocket.ts` (fundir evento de presença, ignorar snapshot com revisão antiga, deduplicar envio de status) e `src/components/BoardStage.tsx` (enviar presença somente na transição). Nenhuma mudança de layout.
- **Testes**: equivalência derivado-por-espectador (votos/ocultação) na suíte existente, testes do coalescedor/dedupe e ensaio de carga com 50 clientes simulados em ambiente local (não roda em CI nem em produção).
- **Compatibilidade**: protocolo interno de sala (cliente/servidor atualizados juntos); snapshots HTTP iniciais e demais eventos mantêm o formato, com campo de revisão aditivo.
