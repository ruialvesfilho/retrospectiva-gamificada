# platform-tenancy Specification

## Purpose
Defines organizations as the isolation and billing boundary of the product, including memberships, roles, and the guarantee that data never crosses between organizations.

## Requirements

### Requirement: Organization owns all product data
Every organization-scoped record (squads, members, retrospective rooms, and their cards, votes, actions, and related history) SHALL belong to exactly one organization, and the system SHALL resolve an explicit organization context for every authenticated request and realtime connection.

#### Scenario: Record is created inside an organization
- **WHEN** an authorized user creates a squad, invites a member, or creates a retrospective room
- **THEN** the new record is stored under the user's active organization and is never created without one

#### Scenario: Request without organization context
- **WHEN** an authenticated request arrives without a resolvable organization context
- **THEN** the system rejects the request and does not read or write organization data

### Requirement: Membership and roles gate access
The system SHALL grant access to an organization's data only through an active membership. Organization roles SHALL be `owner`, `admin`, and `member`; squad membership additionally carries a squad role of `lead` or `member`. At least: owners and admins manage memberships and squads; squad leads facilitate their squads' retrospectives; members participate in their squads' retrospectives. A user MAY hold memberships in multiple organizations with different roles in each, and MAY belong to multiple squads.

#### Scenario: Member accesses own organization
- **WHEN** a user with an active membership opens their organization
- **THEN** the system allows access according to that membership's role

#### Scenario: User without membership is denied
- **WHEN** an authenticated user with no active membership in an organization requests its data
- **THEN** the system denies access and returns no organization data

#### Scenario: Insufficient role is denied
- **WHEN** a member without an administrative role attempts a membership or squad administration action
- **THEN** the system rejects the action and leaves memberships unchanged

### Requirement: Cross-organization isolation
The system SHALL ensure that no list, detail, realtime channel, export, or search result ever contains data from another organization, even when identifiers are guessed or reused.

#### Scenario: Identifier from another organization
- **WHEN** a user requests a squad, room, or member that belongs to a different organization
- **THEN** the system responds as if the record does not exist in their organization

#### Scenario: Lists are scoped to the active organization
- **WHEN** a user lists squads, members, or retrospective rooms
- **THEN** only records from their active organization are returned

### Requirement: Organization creation
An authenticated user SHALL be able to create an organization and become its owner, and the system SHALL record who created it and when.

#### Scenario: User creates an organization
- **WHEN** an authenticated user creates an organization with a name
- **THEN** the organization exists, the creator holds the owner role, and they can immediately access it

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
