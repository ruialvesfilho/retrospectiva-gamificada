## Why

Na lista "Salas Ativas & Histórico no SQLite", o botão "Excluir" só aparece para quem é facilitador da sala, mas a lista não informa quem é o facilitador. Sem essa informação o usuário não entende por que o botão de exclusão está ausente em algumas salas e não consegue identificar rapidamente de quem é a sala antes de entrar.

## What Changes

- Cada card da lista de salas passa a exibir o facilitador da sala, identificado pelo e-mail corporativo.
- Quando o facilitador da sala é o próprio usuário autenticado, o card exibe "você" em vez do e-mail, deixando explícito por que aquele card tem o botão "Excluir".
- Nenhuma mudança de servidor, banco ou contrato de API: `facilitatorEmail` já faz parte do payload de `GET /api/rooms`.

## Capabilities

### New Capabilities

Nenhuma capability nova.

### Modified Capabilities

- `retrospective-workflow`: o requisito de listagem/histórico de salas passa a exigir que o facilitador de cada sala seja exibido na lista, distinguindo o próprio usuário.

## Impact

- `src/components/RoomBrowser.tsx` — renderização do card da sala na lista (linha de metadados).
- `src/shared/retroTypes.ts` — nenhuma alteração de tipo esperada; `RoomSummary.facilitatorEmail` já existe.
- Sem alterações em `server/` (rota `GET /api/rooms` e `listRooms` já retornam `facilitatorEmail`).
- Sem migração de banco de dados.