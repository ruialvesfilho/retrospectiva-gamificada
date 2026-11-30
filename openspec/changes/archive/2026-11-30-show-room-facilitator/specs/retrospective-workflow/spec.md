## ADDED Requirements

### Requirement: Room list identifies each room's facilitator

The room list SHALL display, for every listed room, the facilitator of that room identified by their corporate e-mail. When the listed room's facilitator is the authenticated user viewing the list, the room SHALL identify the facilitator as the current user rather than repeating their own e-mail. This identification SHALL be visible regardless of the room's stage, including closed rooms in the history.

#### Scenario: Participant views the room list

- **WHEN** an authenticated participant opens the room list and at least one room exists
- **THEN** each room card displays the facilitator's corporate e-mail

#### Scenario: Facilitator views their own room in the list

- **WHEN** the authenticated user is the facilitator of a listed room
- **THEN** that room card identifies the facilitator as the current user instead of showing their own e-mail

#### Scenario: Closed room in the history shows its facilitator

- **WHEN** a closed room is listed in the history
- **THEN** its card displays the room's facilitator like any active room

#### Scenario: Facilitator identity is visible without entering the room

- **WHEN** an authenticated participant looks at the room list without opening any room
- **THEN** the facilitator of every listed room is identifiable directly from the list