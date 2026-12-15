## ADDED Requirements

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

An organization that declares allowed e-mail domains SHALL grant `member` access automatically to a person who authenticates with a verified e-mail whose domain is declared, without requiring an invitation and without assigning any squad. Organizations without declared domains SHALL NOT grant automatic access.

#### Scenario: Declared-domain user joins on first sign-in
- **WHEN** a person signs in with a verified e-mail whose domain is declared by an active organization and they are not a member
- **THEN** the system creates/restores their membership as `member` in that organization and they can immediately use it

#### Scenario: Undeclared domain remains invite-only
- **WHEN** a person signs in with a domain that no organization declares (or the organization's declared domains do not include it)
- **THEN** no membership is granted by sign-in and access still requires invitation acceptance

#### Scenario: Returning member is unchanged
- **WHEN** a person who already is a member of the organization signs in again
- **THEN** their existing role and squad memberships are preserved and no duplicate membership is created
