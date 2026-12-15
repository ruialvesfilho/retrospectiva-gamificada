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
