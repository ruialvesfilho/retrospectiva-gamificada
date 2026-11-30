## MODIFIED Requirements

### Requirement: Discuss and create actions against grouped topics

The system SHALL treat a group as one prioritized discussion topic and SHALL allow actions to link to a group, an ungrouped card, or the sprint generally. Selecting a group for discussion SHALL identify the group as the active topic and SHALL include its member cards in the topic context.

The action stage SHALL present as prioritized discussion topics only those topics that received at least one vote. A topic with zero votes SHALL NOT be presented as a discussion topic and SHALL NOT be offered as a linkable topic. For a group, the qualifying vote total SHALL be the number of votes cast for the group as a whole, not the sum of the votes recorded on its individual member cards. When no topic qualifies, the system SHALL inform that no voted topics are available and SHALL continue to allow creating a sprint-wide action.

#### Scenario: Facilitator selects a group for discussion

- **WHEN** the facilitator starts discussion for a grouped topic in the action stage
- **THEN** the active topic is the group, its title is shown, and its member cards are available as discussion context

#### Scenario: Facilitator creates an action linked to a group

- **WHEN** the facilitator selects a group while creating an action
- **THEN** the action is linked to that group and the action plan identifies the group as its linked topic

#### Scenario: Facilitator creates an action linked to an ungrouped card

- **WHEN** the facilitator selects an ungrouped card while creating an action
- **THEN** the action is linked to that card and the action plan identifies the card as its linked topic

#### Scenario: Facilitator creates a sprint-wide action

- **WHEN** the facilitator creates an action without selecting a topic
- **THEN** the action is saved as a sprint-wide action and its topic is displayed as general to the sprint

#### Scenario: Topic with zero votes is excluded from the agenda

- **WHEN** the action stage contains an ungrouped card that received no votes
- **THEN** that card does not appear in the prioritized topics list and is not offered in the topic selector

#### Scenario: Topic with one vote is included in the agenda

- **WHEN** the action stage contains an ungrouped card that received exactly one vote
- **THEN** that card appears in the prioritized topics list and is offered in the topic selector

#### Scenario: Group qualifies through its own votes

- **WHEN** a group received votes cast on the group itself while its member cards hold no individual votes
- **THEN** the group appears in the prioritized topics list, is offered in the topic selector, and its displayed vote total equals the votes cast for the group

#### Scenario: Group with zero votes is excluded from the agenda

- **WHEN** neither a group nor any of its member cards received a vote
- **THEN** the group does not appear in the prioritized topics list and is not offered in the topic selector

#### Scenario: No topic qualifies for the agenda

- **WHEN** the action stage contains topics but none received a vote
- **THEN** the system informs that no voted topics are available and the sprint-wide action option remains selectable