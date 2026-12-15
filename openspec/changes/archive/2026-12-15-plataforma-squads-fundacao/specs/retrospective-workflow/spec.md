## MODIFIED Requirements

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

## ADDED Requirements

### Requirement: Rooms belong to an organization and a squad
Every retrospective room SHALL belong to exactly one squad within exactly one organization. Room creation SHALL require an explicit squad/(organization) context the creator is authorized for, and room history, linking, and realtime channels SHALL be scoped to that squad and organization.

#### Scenario: Facilitator creates a room for their squad
- **WHEN** a squad lead or authorized member creates a retrospective selecting one of their squads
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
