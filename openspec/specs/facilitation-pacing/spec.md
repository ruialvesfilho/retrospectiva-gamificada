# facilitation-pacing Specification

## Purpose

Defines how the retrospective keeps a team on schedule: synchronized, escalating time alerts across all connected participants, awareness of whether the session is running ahead or behind its stage budget, and recovery guidance for the facilitator.

## Requirements

### Requirement: Escalating time alerts for the room timer

The system SHALL emit time alerts for the room timer at a configurable, ordered set of thresholds. The default thresholds SHALL be five minutes remaining (warning), one minute remaining (urgency), and zero remaining (finished). Each alert level SHALL be delivered through visual, audible, and accessible channels simultaneously. The system SHALL NOT repeat the same alert level for the same timer countdown more than once.

#### Scenario: Warning threshold is crossed

- **WHEN** the running room timer reaches five minutes remaining
- **THEN** the system emits a warning-level alert to every connected participant

#### Scenario: Urgency threshold is crossed

- **WHEN** the running room timer reaches one minute remaining
- **THEN** the system emits an urgency-level alert to every connected participant

#### Scenario: Timer reaches zero

- **WHEN** the running room timer reaches zero remaining
- **THEN** the system emits a finished-level alert to every connected participant and the timer stops counting down

#### Scenario: Same threshold is not re-alerted

- **WHEN** a participant pauses and resumes the timer while the remaining time stays within an already-alerted threshold band
- **THEN** the system does not emit that alert level again for the same countdown

#### Scenario: Timer is reset

- **WHEN** the facilitator resets the room timer to its full duration
- **THEN** previously emitted alert levels become eligible to fire again on the new countdown

#### Scenario: Alert channels

- **WHEN** any time alert is emitted
- **THEN** the participant receives a visual indication on the timer, an audible cue unless muted, and an accessible announcement for assistive technology

### Requirement: Escalating time alerts for the topic timer

The system SHALL emit time alerts for the topic timer in the action stage at a configurable, ordered set of thresholds. The default thresholds SHALL be one minute remaining, thirty seconds remaining, and zero remaining. Topic timer alerts SHALL follow the same delivery, non-repetition, reset, and channel rules as room timer alerts.

#### Scenario: Topic timer urgency threshold is crossed

- **WHEN** the running topic timer reaches thirty seconds remaining
- **THEN** the system emits an urgency-level alert to every connected participant

#### Scenario: Topic timer reaches zero

- **WHEN** the running topic timer reaches zero remaining
- **THEN** the system emits a finished-level alert and the topic timer stops counting down

#### Scenario: Topic timer is reset for the next topic

- **WHEN** the facilitator selects a new topic and the topic timer is reset
- **THEN** previously emitted topic alert levels become eligible to fire again

### Requirement: Alerts are synchronized across participants

The system SHALL derive time alerts from the authoritative remaining time and SHALL deliver each alert to all connected participants of the room at the same moment, independent of each client's local clock or timer decrement. A participant who joins or reconnects SHALL receive the correct current remaining time without replaying alerts already emitted for the current countdown.

#### Scenario: All participants receive the same alert

- **WHEN** a time alert threshold is crossed for a room with multiple connected participants
- **THEN** every connected participant receives that alert, and their displayed remaining time is consistent with the server's remaining time

#### Scenario: Background tab does not diverge

- **WHEN** a participant's browser tab is in the background and its local timer would otherwise drift
- **THEN** the displayed remaining time and any alert received match the server's authoritative remaining time

#### Scenario: Late joiner does not replay past alerts

- **WHEN** a participant joins or reconnects after an alert level has already been emitted for the current countdown
- **THEN** the system does not re-emit that alert level to that participant

### Requirement: Session pacing awareness

The system SHALL compare the room timer's elapsed time against the session's stage budget and SHALL classify the session pacing as one of: ahead, on pace, at risk, or behind. The classification SHALL be visible to all participants. The system SHALL also alert when the time spent in the current stage exceeds that stage's defined duration budget.

#### Scenario: Session is on pace

- **WHEN** the elapsed session time is proportional to the stages completed within the configured tolerance
- **THEN** the session pacing is displayed as on pace

#### Scenario: Session falls behind

- **WHEN** the elapsed session time exceeds the time expected for the stages completed beyond the configured tolerance
- **THEN** the session pacing is displayed as at risk or behind, according to the configured severity

#### Scenario: Stage budget is exceeded

- **WHEN** the time spent in the current stage exceeds that stage's defined duration budget
- **THEN** the system emits a stage-budget alert identifying the stage and the exceeded duration

#### Scenario: Pacing updates as the session progresses

- **WHEN** the facilitator advances to a new stage or the room timer changes state
- **THEN** the displayed session pacing is recalculated

### Requirement: Recovery guidance for the facilitator

When the session pacing is classified as behind, the system SHALL offer the facilitator actionable recovery options. Choosing an option SHALL have the described effect and SHALL be visible to participants where it changes shared session state.

#### Scenario: Facilitator shortens the current topic timer

- **WHEN** the session is behind and the facilitator chooses to shorten the current topic timer
- **THEN** the topic timer is reduced to a shorter remaining duration and participants see the updated timer

#### Scenario: Facilitator extends the session

- **WHEN** the session is behind and the facilitator chooses to extend the session
- **THEN** the room timer's remaining duration is increased by the extension amount and the new remaining time is visible to all participants

#### Scenario: Recovery options are not offered when on pace

- **WHEN** the session pacing is ahead or on pace
- **THEN** the recovery options are not presented as a required action

### Requirement: Alert configuration by the facilitator

The system SHALL allow only the facilitator to configure alert behavior for the room, including enabling or disabling audible alerts, selecting alert thresholds, and enabling or disabling browser notifications. The configuration SHALL persist for the room and SHALL apply to all participants. A participant's personal mute preference SHALL take precedence over audible alerts for that participant.

#### Scenario: Facilitator disables audible alerts

- **WHEN** the facilitator disables audible alerts for the room
- **THEN** no participant receives an audible cue for time alerts, while visual and accessible alerts continue

#### Scenario: Facilitator adjusts thresholds

- **WHEN** the facilitator selects different alert thresholds
- **THEN** subsequent time alerts use the updated thresholds

#### Scenario: Non-facilitator attempts to change alert configuration

- **WHEN** a participant who is not the facilitator attempts to change alert configuration
- **THEN** the system rejects the change and the configuration remains unchanged

#### Scenario: Participant mute overrides room audio

- **WHEN** a participant has muted their own audio while audible alerts are enabled for the room
- **THEN** that participant does not hear audible alerts, while other participants continue to

### Requirement: Optional browser notifications

The system SHALL allow a participant to opt in to browser notifications for time alerts. The system SHALL request the browser notification permission only in response to an explicit participant action and SHALL continue to function without notifications when permission is denied or unsupported.

#### Scenario: Participant opts in to notifications

- **WHEN** a participant explicitly enables browser notifications and grants permission
- **THEN** the participant receives browser notifications for subsequent time alerts

#### Scenario: Notification permission is denied

- **WHEN** a participant denies browser notification permission
- **THEN** the system continues to deliver visual and audible alerts and does not repeatedly prompt for permission

#### Scenario: Notifications unsupported

- **WHEN** the participant's browser does not support browser notifications
- **THEN** the option is unavailable or clearly indicated as unsupported and the rest of the alerting behavior still works

### Requirement: No alerts for closed rooms

The system SHALL NOT emit any time alerts for a room that has been closed. Closing a room SHALL stop all pending alerts for that room.

#### Scenario: Closed room emits no alerts

- **WHEN** the room has been closed and any timer threshold would otherwise be crossed
- **THEN** the system emits no time alert for that room
