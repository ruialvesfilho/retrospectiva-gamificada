## MODIFIED Requirements

### Requirement: Vote on grouped cards as one topic

The system SHALL present each card group as one voting target, containing its member cards, and SHALL present each ungrouped card as an individual voting target. A participant SHALL be able to cast at most one vote on a given group or ungrouped card, and every vote target SHALL consume one of that participant's configured votes. The displayed group total SHALL equal the sum of votes cast for that group.

Every report and export of voting results SHALL present a group's vote total as the total cast on the group itself, never as the sum of the votes recorded on its member cards. Member cards of a group SHALL be reported under the group and SHALL NOT be reported as separate topics with their own vote counts. Ungrouped cards SHALL be reported with their own individual vote totals.

#### Scenario: Participant views grouped and ungrouped topics

- **WHEN** the voting stage contains a group and one or more cards outside any group
- **THEN** the participant sees one voting target for the group with its member cards and a separate target for each ungrouped card

#### Scenario: Participant votes for a group

- **WHEN** a participant votes for a group
- **THEN** the group receives one vote for that participant, no member card receives a separate vote, and the participant's remaining vote allowance decreases by one

#### Scenario: Participant exceeds the configured vote limit

- **WHEN** a participant attempts to vote for another group or ungrouped card after using the configured number of votes
- **THEN** the system rejects the vote and leaves the vote totals unchanged

#### Scenario: Participant toggles an existing group vote

- **WHEN** a participant removes a vote previously cast for a group
- **THEN** the group total decreases by one and the participant's remaining vote allowance increases by one

#### Scenario: Existing card votes belong to the same group

- **WHEN** existing persisted data contains votes by one participant on multiple cards that are now members of the same group
- **THEN** the migrated voting state counts at most one vote for that participant on that group

#### Scenario: Facilitator changes group membership after voting begins

- **WHEN** the facilitator adds a card to, removes a card from, or moves a card between groups after votes exist
- **THEN** the system removes votes on the affected group targets and changed cards while preserving votes on unrelated targets

#### Scenario: Voting results are prioritized

- **WHEN** the voting stage ends
- **THEN** groups are ranked by their aggregate vote totals and ungrouped cards are ranked by their individual vote totals

#### Scenario: Markdown export reports a group with its own vote total

- **WHEN** the facilitator exports the retrospective as Markdown and a group received votes while its member cards hold no individual votes
- **THEN** the exported prioritized perceptions show the group once with the group's vote total and list its member cards beneath it without repeating that total on each member card

#### Scenario: Markdown export orders topics by vote total

- **WHEN** the exported prioritized perceptions contain both groups and ungrouped cards
- **THEN** they are ordered by vote total in descending order, with groups and ungrouped cards competing in the same ranking

#### Scenario: Column distribution counts group votes

- **WHEN** a column contains a group that received votes and its member cards hold no individual votes
- **THEN** the column's displayed vote total includes the votes cast on that group

#### Scenario: Board ordering respects group vote totals

- **WHEN** the board is ordered by priority and a group received more votes than any ungrouped card
- **THEN** the group's member cards are ordered ahead of ungrouped cards with fewer votes

#### Scenario: Top-voted card badge considers groups

- **WHEN** a group received the highest vote total in the retrospective
- **THEN** the top-voted-card badge is awarded based on the group's vote total rather than reporting zero for its member cards