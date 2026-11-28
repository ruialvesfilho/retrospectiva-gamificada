## Why

The retrospective flow currently requires facilitators to clear a prefilled room name, start the room timer manually, and treat grouped cards as separate voting and discussion topics. The action-planning screen also contains unused controls and does not clearly show the topic attached to an action, while the final summary has no coordinated way to close the room. These changes make the flow more focused, consistent, and explicit from room setup through its conclusion.

## What Changes

- Start room creation with an empty required sprint/room name.
- Start the persisted 60-minute room timer automatically the first time the facilitator opens a new room at Check-in; do not restart it on participant joins or reconnects.
- Vote on a card group as one topic when grouped, while keeping ungrouped cards individually votable and respecting each participant's vote limit.
- Present grouped cards as one prioritized discussion topic and allow action items to link to that group; keep individual ungrouped cards and sprint-wide actions available.
- Remove Discussion Power-Ups and the acceptance-criteria field from new action creation, preserving previously stored records.
- Show each action's title ("O que será feito?"), linked topic, due date, and assignees in the action plan.
- Add facilitator-controlled room closure. Persist the closed state, notify all connected participants, show an animated thank-you and 10-second countdown, log each participant out when it ends, and reject further room mutations after closure.
- Implement the work in independently reviewable stages. Stop after each stage and wait for explicit user approval before starting the next.

## Capabilities

### New Capabilities

- `retrospective-workflow`: Room setup, collaborative retrospective stages, grouped voting and action planning, and coordinated room closure.

### Modified Capabilities

None. The project has no existing OpenSpec capability specs; the behavior above will be captured in the new capability.

## Impact

- Frontend: `RoomBrowser`, `App`, `VotingStage`, `ActionStage`, and `SummaryStage` components and the WebSocket client.
- Backend: room and board services, room/auth routes, WebSocket events, and SQLite schema/migrations.
- Data compatibility: adapt persisted votes and action-topic links to support groups while retaining existing room history and action criteria. The design will define deterministic handling of legacy per-card votes when cards belong to a group.
- Tests: add/update frontend logic and server integration coverage for first-entry timer behavior, grouped voting and action links, removal of Power-Ups, and closure authorization/broadcast/lockout.
- Delivery: stage implementation and validation so each approved stage can be reviewed before proceeding.
