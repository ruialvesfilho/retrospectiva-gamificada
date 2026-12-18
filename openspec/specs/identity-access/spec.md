# identity-access Specification

## Purpose
Defines the reusable user account that represents a person across organizations, how they authenticate, and how they gain access through membership or invitation instead of a single global corporate domain.

## Requirements

### Requirement: Reusable user account
The system SHALL represent each person once as a user account with a unique e-mail identity, display name, and avatar choice, linked to retrospectives and memberships by account reference rather than by free-text name/e-mail copies.

#### Scenario: Returning user keeps a single account
- **WHEN** a user authenticates again with the same e-mail identity
- **THEN** the system reuses the existing account and preserves their name, avatar, and memberships

#### Scenario: Profile change propagates
- **WHEN** a user changes their display name or avatar
- **THEN** the new values are reflected in their memberships and retrospective participation without editing past rooms

### Requirement: Google authentication
The system SHALL authenticate users with Google OAuth using the verified e-mail as the account identity, and SHALL reject authentication that does not produce a verified e-mail.

#### Scenario: Successful Google sign-in
- **WHEN** a user completes Google sign-in with a verified e-mail
- **THEN** the system creates or reuses their account and establishes an authenticated session

#### Scenario: Google sign-in without verified e-mail
- **WHEN** Google returns no verified e-mail for the sign-in attempt
- **THEN** the system rejects the sign-in and creates no account or session

### Requirement: Access by membership or invitation, not a global domain
Access to an organization SHALL be granted by active membership or by accepting a valid invitation for that person's e-mail. The system SHALL NOT gate all access by a single environment-wide corporate domain; an organization MAY optionally restrict invitations to declared e-mail domains.

#### Scenario: Invited user accepts and joins
- **WHEN** a person with a pending invitation authenticates with the invited e-mail
- **THEN** the system activates their membership in the inviting organization with the invited role

#### Scenario: Non-invited user cannot self-join
- **WHEN** an authenticated user without membership or invitation tries to enter an organization
- **THEN** the system denies access; creating their own new organization remains available

#### Scenario: Organization domain restriction
- **WHEN** an organization declares allowed e-mail domains and an invitation targets an e-mail outside them
- **THEN** the system rejects the invitation or its acceptance

### Requirement: Development mock authentication stays development-only
Mock authentication SHALL remain available only when explicitly enabled for local development and SHALL be always disabled in production.

#### Scenario: Mock login in production
- **WHEN** mock authentication is attempted while production mode is active
- **THEN** the system refuses the mock login and offers only real authentication

### Requirement: E-mail delivery of invitations

When mail delivery is configured, creating an invitation SHALL send an e-mail to the invited address containing the acceptance link for that invitation. Every invitation SHALL also remain acceptable through the copyable link shown to the creating administrator, and a delivery failure SHALL NOT invalidate or revoke the invitation.

#### Scenario: Configured sender delivers the invitation
- **WHEN** an owner/admin creates an invitation and mail delivery is configured
- **THEN** the invited address receives an e-mail with the acceptance link, and accepting it completes the join as before

#### Scenario: No sender configured keeps manual link flow
- **WHEN** mail delivery is not configured and an owner/admin creates an invitation
- **THEN** no e-mail is sent, the copyable acceptance link is shown, and accepting it completes the join as before

#### Scenario: Delivery failure does not invalidate the invitation
- **WHEN** sending the invitation e-mail fails after the invitation was created
- **THEN** the invitation remains valid, the administrator still gets the copyable link, and the failure is recorded in server logs

### Requirement: Domain-declared organization entry

An organization that declares allowed e-mail domains SHALL grant `member` access automatically to a person who authenticates with a verified e-mail whose domain is declared, without requiring an invitation. When the organization has an active squad named `Tribo Comercial`, the person SHALL also be linked automatically as a plain `member` of that squad — idempotently, without overriding an existing squad role or reviving a removed squad link. Organizations without declared domains SHALL NOT grant automatic access.

#### Scenario: Declared-domain user joins on first sign-in
- **WHEN** a person signs in with a verified e-mail whose domain is declared by an active organization and they are not a member
- **THEN** the system creates/restores their membership as `member` in that organization, links them as a plain member of the active squad named `Tribo Comercial` when such squad exists, and they can immediately use it

#### Scenario: Undeclared domain remains invite-only
- **WHEN** a person signs in with a domain that no organization declares (or the organization's declared domains do not include it)
- **THEN** no membership is granted by sign-in and access still requires invitation acceptance

#### Scenario: Returning member is unchanged
- **WHEN** a person who already is a member of the organization signs in again
- **THEN** their existing role and squad memberships are preserved and no duplicate membership is created
