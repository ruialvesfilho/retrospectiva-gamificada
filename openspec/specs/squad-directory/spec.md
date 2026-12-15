# squad-directory Specification

## Purpose
Defines the minimal, reusable directory of squads and their members that the retrospective module — and future people-management modules — are built upon.

## Requirements

### Requirement: Squad registration within an organization
Authorized members (owner, admin, or squad_lead) SHALL be able to create, list, rename, and archive squads inside their own organization. Squads SHALL NOT be visible or mutable across organizations.

#### Scenario: Squad lead creates a squad
- **WHEN** a squad lead in an organization creates a squad with a name
- **THEN** the squad appears in that organization's directory and in no other organization

#### Scenario: Member attempts squad administration
- **WHEN** a plain member attempts to create or rename a squad
- **THEN** the system rejects the action

#### Scenario: Archived squad is preserved
- **WHEN** an authorized member archives a squad with historical retrospectives
- **THEN** the squad leaves active listings but its retrospective history remains intact and readable by authorized members

### Requirement: Squad membership links people to squads
A squad SHALL have members linked to user accounts (or pending invitations by e-mail that become linked on acceptance), each with the person's display name, avatar, and organization role. A person MAY belong to multiple squads.

#### Scenario: Invited member joins a squad
- **WHEN** an organization invites an e-mail to join a squad and that person accepts
- **THEN** the squad lists that person with their account name and avatar, and they can participate in the squad's retrospectives

#### Scenario: Person in multiple squads
- **WHEN** the same user is a member of two squads in the same organization
- **THEN** both squads list the user, and each squad's retrospectives remain scoped to that squad

#### Scenario: Member removed from squad
- **WHEN** an authorized member removes a person from a squad
- **THEN** the person loses access to that squad's new retrospectives while their historical participation records are preserved
