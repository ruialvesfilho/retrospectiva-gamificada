## Context

Ver `proposal.md` — Why. A lista de salas é renderizada em `src/components/RoomBrowser.tsx` a partir de `GET /api/rooms`, cujo payload já inclui `RoomSummary.facilitatorEmail` (preenchido por `listRooms` em `server/services/roomService.ts`). Nenhum dado adicional precisa ser buscado ou derivado no servidor.

O card da sala já possui uma linha de metadados (tema · etapa · participantes · boss · XP · ações) renderizada com `font-mono` e separadores `·`, e já compara `r.facilitatorEmail === user.email` para decidir se mostra o botão "Excluir". Essa comparação existente é o gancho natural para a nova informação.

## Goals / Non-Goals

**Goals:**
- Tornar o facilitador de cada sala visível na lista, sem abrir a sala.
- Reutilizar a comparação `facilitatorEmail === user.email` já existente, mantendo uma única fonte de verdade para "sou o facilitador desta sala".
- Preservar o layout responsivo do card e a legibilidade em tema claro e escuro.

**Non-Goals:**
- Resolver o nome de exibição do facilitador (exigiria JOIN em `participantes` e mudança de contrato da API).
- Alterar permissões de exclusão ou qualquer regra de autorização.
- Alterar `server/`, `database.ts` ou o tipo `RoomSummary`.

## Decisions

### D1 — Reutilizar `facilitatorEmail` do payload existente

**Decisão:** exibir `r.facilitatorEmail` diretamente, sem alterar a API.

**Por quê:** o campo já é retornado e já é a base da checagem de exclusão. Introduzir um `facilitatorName` exigiria JOIN em `participantes` e alteraria o contrato de `RoomSummary` — custo desproporcional para um ganho apenas cosmético.

**Alternativas descartadas:**
- *JOIN para trazer o nome* — mais legível, mas amplia superfície (query, tipo, testes) sem mudança de comportamento.
- *Resolver o nome no cliente* — exigiria carregar participantes de todas as salas listadas.

### D2 — Texto "você" para o próprio usuário

**Decisão:** quando `r.facilitatorEmail === user.email`, renderizar `você` (com o e-mail como `title`/`aria-label` para acessibilidade); caso contrário, renderizar o e-mail.

**Por quê:** o objetivo declarado da melhoria é explicar por que o botão "Excluir" existe apenas em algumas salas. Dizer "Facilitador: você" conecta diretamente a informação à ação disponível, sem repetir um e-mail que o usuário já conhece.

**Alternativa descartada:** sempre mostrar o e-mail — não cria a associação com o botão de exclusão e gasta espaço com informação redundante para o próprio usuário.

### D3 — Posição na linha de metadados existente

**Decisão:** inserir o facilitador na mesma linha de metadados (com o mesmo separador `·`), logo após o tema, usando o ícone `UserRound` (ou `User`) do `lucide-react` para consistência com `Users`/`Swords`/`Flame` já usados.

**Por quê:** mantém o padrão visual existente, evita criar uma segunda linha e não aumenta a altura do card. O ícone preserva a legibilidade quando a linha quebra em telas estreitas.

## Risks / Trade-offs

- **[E-mails longos quebram o layout em telas estreitas]** → o container já usa `flex-wrap` e `min-w-0`; o e-mail entra como item flexível com `truncate` e `title` com o valor completo, mantendo o card íntegro.
- **[Confundir "facilitador" com "quem pode entrar"]** → o rótulo explícito "Facilitador:" elimina a ambiguidade, e "você" reforça o vínculo com a permissão de exclusão.
- **[Divergência entre a checagem de exclusão e o rótulo]** → ambos derivam da mesma expressão `r.facilitatorEmail === user.email`; extrair para uma variável local por card evita que as duas condições se separem no futuro.

## Migration Plan

Sem migração. Mudança apenas de apresentação no cliente: build + deploy padrão (`script/release.sh --deploy`). Rollback = reverter o commit ou `deploy/rollback.sh` na VM.

## Open Questions

Nenhuma.