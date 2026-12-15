## ADDED Requirements

### Requirement: Rename squad from the interface

An owner/admin of the organization (and a squad lead for squads in their organization, per the existing role matrix) SHALL be able to rename a squad from the organization panel. Renaming SHALL NOT affect rooms, memberships or streak history bound to that squad.

#### Scenario: Rename squad in the panel
- **WHEN** an authorized user renames a squad in the panel
- **THEN** the new name appears in the squad list and in the retrospective form selector, and past retrospectives of that squad keep working

#### Scenario: Invalid rename is rejected
- **WHEN** the proposed squad name is empty after trimming
- **THEN** the system rejects the rename and keeps the current name

### Requirement: Squad member administration from the interface

An organization owner/admin SHALL be able to list a squad's members, add an existing organization member to a squad with a squad role, and remove a squad member from the interface. Removal SHALL be soft (participation history preserved). Adding a person who is not an organization member SHALL be rejected.

#### Scenario: Add existing organization member to a squad
- **WHEN** an owner/admin adds an organization member to a squad
- **THEN** that person appears in the squad's member list and can participate in that squad's retrospectives

#### Scenario: Non-member cannot be added to a squad
- **WHEN** an owner/admin tries to add a person who is not an organization member to a squad
- **THEN** the system rejects the addition and suggests inviting them to the organization first

#### Scenario: Remove squad member preserving history
- **WHEN** a squad member is removed from the squad
- **THEN** they no longer participate through that squad, and their past cards, votes and rooms remain recorded
