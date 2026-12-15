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

### Requirement: Tribe registration and squad assignment

The system SHALL support tribes as a grouping between organization and squads. An organization owner/admin SHALL be able to create, rename and archive tribes, and SHALL be able to assign a squad to at most one tribe or leave it without a tribe. A squad without a tribe SHALL remain fully usable.

#### Scenario: Squad assigned to a tribe
- **WHEN** an owner/admin assigns a squad to a tribe
- **THEN** the squad is listed under that tribe, and tribe-level views and metrics can include it

#### Scenario: Squad without a tribe keeps working
- **WHEN** a squad has no tribe assigned
- **THEN** its retrospectives, memberships and history behave exactly as squads with a tribe

#### Scenario: Archive tribe preserves squads
- **WHEN** a tribe is archived
- **THEN** its squads remain active (unassigned) with their history intact

### Requirement: Person registry within a squad

The system SHALL maintain a person registry independent of login accounts: each person belongs to exactly one squad of one organization, may optionally link to a login account, and carries employee attributes (name, e-mail, badge, job title, seniority, primary stack, hire date, status). E-mail and badge SHALL be unique per organization when present. A person SHALL be registrable without any login account.

#### Scenario: Register a person without a login account
- **WHEN** an owner/admin registers a person with squad, name, e-mail and employee attributes but no login link
- **THEN** the person appears in the squad's registry and can be referenced by future modules (1:1, skills, metrics)

#### Scenario: Link a person to a login account
- **WHEN** a person is linked to an existing login account
- **THEN** the system resolves that person's application roles from the account's memberships, and a squad's leader is the linked person holding the squad `lead` role

#### Scenario: Uniqueness within the organization
- **WHEN** a registration reuses an e-mail or badge already present in the same organization
- **THEN** the system rejects the registration and keeps the existing record unchanged
