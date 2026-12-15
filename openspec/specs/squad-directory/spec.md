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

### Requirement: Exclusão da ficha de Pessoa da squad
Um administrador da squad (owner/admin da organização ou líder dela) SHALL poder excluir a ficha de Pessoa de um integrante da sua squad. A exclusão SHALL ser restrita à ficha da organização e da squad informadas (identificadores de outra organização ou squad respondem como não encontrado), SHALL NOT remover a conta de login, a membership da organização nem os acessos da conta a outras squads, e o histórico de retrospectivas permanece preservado.

#### Scenario: Líder exclui a ficha de um integrante da própria squad
- **WHEN** o líder exclui a ficha de uma Pessoa da squad que lidera
- **THEN** a ficha deixa de existir e de aparecer nas listagens, mantendo-se a conta e seus acessos

#### Scenario: Líder de outra squad não exclui a ficha
- **WHEN** um líder tenta excluir uma ficha de Pessoa de uma squad que não lidera (e não é owner/admin da organização)
- **THEN** a operação é rejeitada por autorização

#### Scenario: Ficha de outra organização não é alcançável
- **WHEN** uma requisição referencia uma ficha existente apenas em outra organização
- **THEN** a resposta é "não encontrada", sem revelar o registro alheio

### Requirement: Ficha vinculada localizada em qualquer squad da organização
Para exibição de integrantes, os dados da ficha de Pessoa vinculada a uma conta SHALL ser localizáveis a partir do vínculo com a conta em qualquer squad da mesma organização — uma pessoa pode ser líder de várias squads e a conta de owner simultaneamente, mantendo uma única ficha (em sua squad principal). A listagem de membros de uma squad SHALL incluir cargo e senioridade da ficha vinculada quando ela existir, em qualquer que seja a squad da ficha.

#### Scenario: Cargo visível na squad liderada secundária
- **WHEN** um líder tem ficha cadastrada na squad A e acessa a squad B, que também lidera
- **THEN** a listagem de membros de B inclui o cargo e a senioridade da ficha de A para aquele usuário

#### Scenario: Conta sem ficha em squad alguma
- **WHEN** uma conta membro de uma squad não tem ficha de Pessoa em nenhuma squad da organização
- **THEN** cargo e senioridade vêm nulos na listagem dessa squad
