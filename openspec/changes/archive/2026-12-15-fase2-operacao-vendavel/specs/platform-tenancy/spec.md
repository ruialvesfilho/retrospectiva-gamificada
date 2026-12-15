## ADDED Requirements

### Requirement: Organization member administration

An organization owner or admin SHALL be able to list the organization's members with their roles, change a member's role between `admin` and `member`, and remove a member. Removal SHALL be soft (history preserved), SHALL take effect immediately for access, and SHALL NOT leave the organization without an owner. Plain members SHALL NOT perform these administrative actions.

#### Scenario: Admin lists members and changes a role
- **WHEN** an owner/admin opens member administration and promotes a `member` to `admin`
- **THEN** the member list reflects the new role and the promoted user gains administrative actions

#### Scenario: Last owner is protected
- **WHEN** the only owner is demoted or removed
- **THEN** the system rejects the action and the owner keeps their role

#### Scenario: Removed member loses access, history remains
- **WHEN** a member is removed from the organization
- **THEN** their subsequent requests to that organization's resources are denied, and their past retrospectives and participation records remain intact

#### Scenario: Plain member cannot administer
- **WHEN** a plain `member` attempts to list-for-administration, re-role or remove organization members
- **THEN** the system denies the action

### Requirement: Rename organization

An organization owner or admin SHALL be able to rename the organization by changing its display name. The slug SHALL remain unchanged in this phase. Plain members SHALL NOT rename the organization.

#### Scenario: Rename reflects across the UI
- **WHEN** an owner/admin renames the organization
- **THEN** the new name appears in organization selectors and member lists, and existing rooms, squads and memberships are unaffected

#### Scenario: Invalid rename is rejected
- **WHEN** the proposed name is empty after trimming
- **THEN** the system rejects the rename and keeps the current name
