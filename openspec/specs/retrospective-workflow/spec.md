# retrospective-workflow Specification

## Purpose

Defines the user-visible retrospective lifecycle, from creating and facilitating a room through grouped prioritization, action planning, and a coordinated, persistent conclusion.

## Requirements

### Requirement: Room creation starts with an empty required name
The system SHALL present the sprint/room name field empty when opening the create-room form and SHALL require a non-blank name before creating the room.

#### Scenario: Facilitator opens create-room form
- **WHEN** the facilitator opens the form to create a retrospective
- **THEN** the sprint/room name field is empty

#### Scenario: Facilitator submits a blank name
- **WHEN** the facilitator submits a name containing only whitespace
- **THEN** the system SHALL reject the request and SHALL NOT create a room

### Requirement: Start the room timer on the facilitator's first Check-in entry
The system SHALL automatically start the room's persisted 60-minute timer the first time its facilitator enters a newly created room at the Check-in stage. The system SHALL NOT restart the timer when participants join, reconnect, or revisit the room.

#### Scenario: Facilitator first enters a new room
- **WHEN** the facilitator opens a newly created room whose stage is Check-in and whose room timer has not started
- **THEN** the system starts the 60-minute room timer and synchronizes its running state and remaining time to room participants

#### Scenario: Participant joins or reconnects
- **WHEN** a participant other than the facilitator joins or reconnects to the room
- **THEN** the system preserves the existing timer state and remaining time

#### Scenario: Facilitator revisits a room with a previously started timer
- **WHEN** the facilitator opens a room whose timer has already been started
- **THEN** the system preserves the existing timer state and remaining time instead of starting a fresh 60-minute timer

### Requirement: Vote on grouped cards as one topic
The system SHALL present each card group as one voting target, containing its member cards, and SHALL present each ungrouped card as an individual voting target. A participant SHALL be able to cast at most one vote on a given group or ungrouped card, and every vote target SHALL consume one of that participant's configured votes. The displayed group total SHALL equal the sum of votes cast for that group.

Every report and export of voting results SHALL present a group's vote total as the total cast on the group itself, never as the sum of the votes recorded on its member cards. Member cards of a group SHALL be reported under the group and SHALL NOT be reported as separate topics with their own vote counts. Ungrouped cards SHALL be reported with their own individual vote totals.

#### Scenario: Participant views grouped and ungrouped topics
- **WHEN** the voting stage contains a group and one or more cards outside any group
- **THEN** the participant sees one voting target for the group with its member cards and a separate target for each ungrouped card

#### Scenario: Participant votes for a group
- **WHEN** a participant votes for a group
- **THEN** the group receives one vote for that participant, no member card receives a separate vote, and the participant's remaining vote allowance decreases by one

#### Scenario: Participant exceeds the configured vote limit
- **WHEN** a participant attempts to vote for another group or ungrouped card after using the configured number of votes
- **THEN** the system rejects the vote and leaves the vote totals unchanged

#### Scenario: Participant toggles an existing group vote
- **WHEN** a participant removes a vote previously cast for a group
- **THEN** the group total decreases by one and the participant's remaining vote allowance increases by one

#### Scenario: Existing card votes belong to the same group
- **WHEN** existing persisted data contains votes by one participant on multiple cards that are now members of the same group
- **THEN** the migrated voting state counts at most one vote for that participant on that group

#### Scenario: Facilitator changes group membership after voting begins
- **WHEN** the facilitator adds a card to, removes a card from, or moves a card between groups after votes exist
- **THEN** the system removes votes on the affected group targets and changed cards while preserving votes on unrelated targets

#### Scenario: Voting results are prioritized
- **WHEN** the voting stage ends
- **THEN** groups are ranked by their aggregate vote totals and ungrouped cards are ranked by their individual vote totals

#### Scenario: Markdown export reports a group with its own vote total
- **WHEN** the facilitator exports the retrospective as Markdown and a group received votes while its member cards hold no individual votes
- **THEN** the exported prioritized perceptions show the group once with the group's vote total and list its member cards beneath it without repeating that total on each member card

#### Scenario: Markdown export orders topics by vote total
- **WHEN** the exported prioritized perceptions contain both groups and ungrouped cards
- **THEN** they are ordered by vote total in descending order, with groups and ungrouped cards competing in the same ranking

#### Scenario: Column distribution counts group votes
- **WHEN** a column contains a group that received votes and its member cards hold no individual votes
- **THEN** the column's displayed vote total includes the votes cast on that group

#### Scenario: Board ordering respects group vote totals
- **WHEN** the board is ordered by priority and a group received more votes than any ungrouped card
- **THEN** the group's member cards are ordered ahead of ungrouped cards with fewer votes

#### Scenario: Top-voted card badge considers groups
- **WHEN** a group received the highest vote total in the retrospective
- **THEN** the top-voted-card badge is awarded based on the group's vote total rather than reporting zero for its member cards

### Requirement: Discuss and create actions against grouped topics
The system SHALL treat a group as one prioritized discussion topic and SHALL allow actions to link to a group, an ungrouped card, or the sprint generally. Selecting a group for discussion SHALL identify the group as the active topic and SHALL include its member cards in the topic context.

The action stage SHALL present as prioritized discussion topics only those topics that received at least one vote. A topic with zero votes SHALL NOT be presented as a discussion topic and SHALL NOT be offered as a linkable topic. For a group, the qualifying vote total SHALL be the number of votes cast for the group as a whole, not the sum of the votes recorded on its individual member cards. When no topic qualifies, the system SHALL inform that no voted topics are available and SHALL continue to allow creating a sprint-wide action.

#### Scenario: Facilitator selects a group for discussion
- **WHEN** the facilitator starts discussion for a grouped topic in the action stage
- **THEN** the active topic is the group, its title is shown, and its member cards are available as discussion context

#### Scenario: Facilitator creates an action linked to a group
- **WHEN** the facilitator selects a group while creating an action
- **THEN** the action is linked to that group and the action plan identifies the group as its linked topic

#### Scenario: Facilitator creates an action linked to an ungrouped card
- **WHEN** the facilitator selects an ungrouped card while creating an action
- **THEN** the action is linked to that card and the action plan identifies the card as its linked topic

#### Scenario: Facilitator creates a sprint-wide action
- **WHEN** the facilitator creates an action without selecting a topic
- **THEN** the action is saved as a sprint-wide action and its topic is displayed as general to the sprint

#### Scenario: Topic with zero votes is excluded from the agenda
- **WHEN** the action stage contains an ungrouped card that received no votes
- **THEN** that card does not appear in the prioritized topics list and is not offered in the topic selector

#### Scenario: Topic with one vote is included in the agenda
- **WHEN** the action stage contains an ungrouped card that received exactly one vote
- **THEN** that card appears in the prioritized topics list and is offered in the topic selector

#### Scenario: Group qualifies through its own votes
- **WHEN** a group received votes cast on the group itself while its member cards hold no individual votes
- **THEN** the group appears in the prioritized topics list, is offered in the topic selector, and its displayed vote total equals the votes cast for the group

#### Scenario: Group with zero votes is excluded from the agenda
- **WHEN** neither a group nor any of its member cards received a vote
- **THEN** the group does not appear in the prioritized topics list and is not offered in the topic selector

#### Scenario: No topic qualifies for the agenda
- **WHEN** the action stage contains topics but none received a vote
- **THEN** the system informs that no voted topics are available and the sprint-wide action option remains selectable

### Requirement: Action creation omits acceptance criteria and displays action details
The system SHALL NOT request acceptance criteria when creating a new action. Each action in the plan SHALL display its action description ("O que será feito?"), linked topic, due date, and responsible participants. Existing acceptance-criteria data SHALL be preserved and SHALL NOT be required to create or display an action.

#### Scenario: Facilitator creates a new action
- **WHEN** the facilitator opens the new action form
- **THEN** the form does not display or require an acceptance-criteria field

#### Scenario: Participant views an action in the plan
- **WHEN** an action is listed in the plan
- **THEN** its action description, linked topic, due date, and responsible participants are visible

#### Scenario: Existing action has acceptance criteria
- **WHEN** an existing action record contains acceptance-criteria data
- **THEN** the system preserves that data and continues to show the action's required details

### Requirement: Discussion Power-Ups are not available
The system SHALL NOT present or accept Discussion Power-Up activations during the action stage. Existing historical Power-Up records SHALL NOT be deleted as part of this change.

#### Scenario: Participant opens the action stage
- **WHEN** a participant views the discussion and action-planning interface
- **THEN** no Discussion Power-Up controls are shown

#### Scenario: Client submits a Power-Up activation
- **WHEN** a client attempts to activate a Discussion Power-Up
- **THEN** the system rejects or ignores the activation without changing timer, Boss, XP, or Power-Up history

### Requirement: Facilitator can close a retrospective for all participants
The system SHALL allow only the facilitator to close a retrospective from its summary stage. Closure SHALL be persisted, broadcast to all connected participants, and make the room read-only. Connected participants SHALL see an animated thank-you message and a 10-second countdown, then be logged out automatically. A closed room SHALL remain in the room history and SHALL be available to authenticated participants as a read-only summary when opened later.

#### Scenario: Facilitator closes the retrospective
- **WHEN** the facilitator chooses to end the retrospective from the summary stage
- **THEN** the system persists the closed state and broadcasts the closure to all connected participants

#### Scenario: Non-facilitator attempts to close the retrospective
- **WHEN** a participant who is not the facilitator attempts to close the room
- **THEN** the system rejects the request and leaves the room open

#### Scenario: Connected participant receives closure
- **WHEN** a connected participant receives the room-closure notification
- **THEN** the participant sees the animated thank-you message and a 10-second countdown

#### Scenario: Closure countdown expires
- **WHEN** 10 seconds have elapsed after the closure notification
- **THEN** the application clears the participant's authenticated session and returns them to the unauthenticated state

#### Scenario: Participant opens a closed room later
- **WHEN** an authenticated participant opens a room that was previously closed
- **THEN** the room remains in history and is displayed as a read-only summary without starting a new closure countdown

#### Scenario: Client attempts to modify a closed room
- **WHEN** any client attempts to change room data after closure
- **THEN** the system rejects the mutation and preserves the closed room's data

### Requirement: Room list identifies each room's facilitator
The room list SHALL display, for every listed room, the facilitator of that room identified by the facilitator's display name and corporate e-mail from their linked user account. When the listed room's facilitator is the authenticated user viewing the list, the room SHALL identify the facilitator as the current user rather than repeating their own name/e-mail. This identification SHALL be visible regardless of the room's stage, including closed rooms in the history.

#### Scenario: Participant views the room list
- **WHEN** an authenticated participant opens the room list and at least one room exists
- **THEN** each room card displays the facilitator's display name and corporate e-mail

#### Scenario: Facilitator views their own room in the list
- **WHEN** the authenticated user is the facilitator of a listed room
- **THEN** that room card identifies the facilitator as the current user instead of showing their own identity

#### Scenario: Closed room in the history shows its facilitator
- **WHEN** a closed room is listed in the history
- **THEN** its card displays the room's facilitator like any active room

#### Scenario: Facilitator identity is visible without entering the room
- **WHEN** an authenticated participant looks at the room list without opening any room
- **THEN** the facilitator of every listed room is identifiable directly from the list

### Requirement: Rooms belong to an organization and a squad
Every retrospective room SHALL belong to exactly one squad within exactly one organization. Room creation SHALL require an explicit squad/(organization) context the creator is authorized for, and room history, linking, and realtime channels SHALL be scoped to that squad and organization. Only organization owners/admins, or users who lead the target squad AND have an active Pessoa record linked to their account in the organization, SHALL be able to create rooms; other squad members SHALL NOT create rooms (they may still view and join rooms of squads they belong to).

#### Scenario: Facilitator creates a room for their squad
- **WHEN** an organization owner/admin, or a squad lead with an active linked Pessoa record, creates a retrospective selecting the squad they lead (owners/admins may select any squad)
- **THEN** the room is stored under that squad and organization and appears only in that context's history

#### Scenario: Room from another squad is not accessible
- **WHEN** a member of squad A requests a room belonging to squad B or to another organization
- **THEN** the system responds as if the room does not exist in their context

#### Scenario: Realtime channel is scoped to the room's context
- **WHEN** a participant connects to a room over WebSocket
- **THEN** they receive only that room's events, and no other squad's or organization's events

### Requirement: Participants are linked squad members
Room participants SHALL be linked to user accounts/memberships of the room's squad. Joining a room SHALL NOT require re-entering name, e-mail, or avatar free text. Historical records of former members SHALL be preserved after they leave a squad.

#### Scenario: Member joins with their account identity
- **WHEN** a squad member opens the room's retrospective
- **THEN** they participate under their account name and avatar without manual identification

#### Scenario: Non-member cannot join
- **WHEN** a user who is not a member of the room's squad attempts to join the retrospective
- **THEN** the system denies entry and records no participation

### Requirement: Previous room and streak stay within the squad
A room's previous retrospective and its streak multiplier SHALL be computed only from earlier rooms of the same squad in the same organization. Rooms from other squads or organizations SHALL NOT influence the streak or be offered as linkable previous retrospectives.

#### Scenario: Previous room comes from the same squad
- **WHEN** a facilitator creates a room and selects the squad's previous retrospective
- **THEN** the new room links to it and the streak is computed from that squad's completed actions

#### Scenario: Other squad's room is not offered
- **WHEN** a facilitator opens room creation for squad A
- **THEN** linkable previous retrospectives contain only squad A's rooms, never squad B's or another organization's

#### Scenario: Unlinked room has no streak
- **WHEN** a facilitator creates a room without linking a previous retrospective
- **THEN** its streak multiplier is neutral and no other squad's history affects it

### Requirement: Atualizações de presença não distribuem o snapshot completo

Mudanças de presença (`idle`, `typing`, `ready`) SHALL ser propagadas como evento leve contendo apenas quem mudou e o novo status, fundido ao estado local de cada cliente. Status repetido (sem mudança efetiva) não gera escrita nem propagação. A digitação de um card não pode gerar distribuição do snapshot completo da sala.

#### Scenario: Teclas digitadas não disparam snapshot
- **WHEN** um participante digita o texto de um card (status já `typing`)
- **THEN** nenhum snapshot completo é montado ou distribuído por causa das teclas, e os demais clientes continuam vendo o indicador de digitação ativo

#### Scenario: Transição de presença chega a todos sem snapshot
- **WHEN** um participante passa de `idle` para `typing` ou de `typing` para `ready`
- **THEN** todos os clientes conectados recebem a mudança de presença e atualizam apenas o status daquele participante

#### Scenario: Quem entra no meio já vê a presença atual
- **WHEN** um cliente conecta numa sala já em andamento
- **THEN** o snapshot inicial contém os status de presença vigentes, sem depender de eventos anteriores

### Requirement: Uma montagem de dados por distribuição aos espectadores

Cada distribuição de atualização de uma sala SHALL montar os dados da sala uma única vez, independentemente do número de espectadores conectados. Campos individuais de cada espectador (seus votos, votos usados restantes e a ocultação dos cards de outros autores durante a escrita) SHALL ser derivados dessa montagem única, sem novas consultas ao banco por espectador.

#### Scenario: Dezenas de espectadores não multiplicam as consultas
- **WHEN** uma atualização é distribuída numa sala com dezenas de clientes conectados
- **THEN** o número de consultas para montar a atualização é o mesmo de uma sala com um único cliente

#### Scenario: Visão individual preservada na distribuição única
- **WHEN** a mesma atualização é entregue a autores e não-autores durante a etapa de escrita
- **THEN** cada autor vê os próprios cards e os alheios ocultos, e cada cliente vê corretamente os votos que ele próprio deu — igual ao comportamento atual

### Requirement: Rajadas simultâneas são coalescidas sem perder o estado final

Alterações quase simultâneas na mesma sala SHALL ser agrupadas numa janela curta e distribuídas uma única vez ao final da janela, com número de revisão monotônico crescente por sala. Nenhuma alteração é perdida e nenhum cliente aplica uma revisão mais antiga sobre uma mais nova, mesmo se mensagens chegarem fora de ordem.

#### Scenario: Rajada de votos gera uma distribuição
- **WHEN** dezenas de votos chegam em poucos instantes na etapa de votação
- **THEN** os clientes recebem a atualização consolidada ao final da janela, já com todos os votos da rajada refletidos nos totais

#### Scenario: Snapshot atrasado não sobrescreve o novo
- **WHEN** um cliente recebe uma revisão mais antiga depois de já ter aplicado uma mais nova
- **THEN** a mais antiga é ignorada e o estado exibido permanece o da revisão mais nova

#### Scenario: Mudança de etapa não fica presa na janela
- **WHEN** o facilitador muda a etapa da sala
- **THEN** a distribuição acontece ao final da mesma janela curta, sem atraso perceptível além dela

### Requirement: Sala com cinquenta participantes simultâneos é utilizável

Com ~50 participantes conectados na mesma sala e um volume típico de cards (~150), rajadas simultâneas de presença, criação de cards e votação SHALL completar com propagação rápida e estado final consistente entre todos os clientes, sem desconexões em cascata nem degradação progressiva pelo tamanho da sala.

#### Scenario: Ensaio de carga com cinquenta clientes simulados
- **WHEN** um ensaio local conecta 50 clientes simulados e dispara rajadas de digitação, criação de cards e votação, medindo o tempo até cada cliente receber o estado correspondente
- **THEN** a propagação p95 fica abaixo de 1 segundo, sem desconexões, e ao final todos os clientes convergem para o mesmo estado da sala

#### Scenario: Pico não degrada as ações seguintes
- **WHEN** uma rajada de escrita termina e o facilitador avança a etapa
- **THEN** as distribuições seguintes voltam ao comportamento normal imediatamente, sem fila acumulada de snapshots
