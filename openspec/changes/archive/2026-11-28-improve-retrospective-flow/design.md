## Context

See `proposal.md` for motivation and `specs/retrospective-workflow/spec.md` for user-visible requirements.

The app is a single Node/Express process serving the React client, authenticated REST endpoints, and room-scoped WebSockets. SQLite is initialized in `server/database.ts`; schema setup currently uses `CREATE TABLE IF NOT EXISTS` rather than a versioned migration framework. Room stages, the general timer, topic timer, card groups, card-level votes, and action items are persisted. The facilitator controls stage changes and both timers. Room mutations are handled through the WebSocket plus a small set of REST routes.

## Goals / Non-Goals

**Goals:**
- Keep the room's canonical state and permissions on the server so simultaneous participants observe the same timer, votes, topic links, and closure.
- Make group a first-class voting/discussion/action topic while retaining individual ungrouped cards and existing room history.
- Apply additive, repeatable SQLite migrations that preserve existing action and retrospective data.
- Keep each implementation stage independently testable and reviewable, with an explicit user approval pause before beginning the next stage.

**Non-Goals:**
- Changing the six-stage retrospective structure, vote limit policy, timer duration, or XP/Boss formulas.
- Deleting old Power-Up or acceptance-criteria records.
- Automatically closing a room when the timer expires or when the facilitator leaves.
- Introducing a multi-process or distributed coordination service.

## Decisions

### Persist first timer start separately from running state

Add a nullable `timer_started_at` (or equivalent persistent started marker) to `salas`. On the authenticated facilitator's first room snapshot request in stage 1, use a transaction/conditional update to initialize and start the existing 60-minute timer only if the marker is null. Persist the marker before broadcasting the updated snapshot. Timer start, pause, or reset controls must preserve the marker after its first start.

This avoids treating `timer_running = 0` as proof that the timer has never started: it can also mean the facilitator paused it. It also makes concurrent first loads idempotent. Participant joins and WebSocket reconnects only read the server's timer state.

Alternative considered: start a browser interval when the room component mounts. Rejected because each participant would have an independent timer and refresh/reconnect could restart it.

### Represent votes against one concrete target

Replace the card-only vote constraint with a target model that distinguishes a card target from a cluster target. Preserve room and participant identity, and enforce one vote per participant per target with database uniqueness. Validate target ownership within the room in the service layer. Return vote totals and the current participant's vote state for each voting target; the client renders one aggregate group target with its member cards and standalone targets for ungrouped cards.

Migrate existing card votes transactionally: ungrouped-card votes remain card votes; votes on cards in a group become one group vote per participant, retaining the earliest vote record when a participant had voted for multiple cards in that group. Recompute totals from migrated vote rows. When a card is added to, removed from, or moved between groups after voting exists, identify old and new affected group/card targets before changing membership and remove only votes for those targets; unrelated votes remain intact. A group rename does not change vote targets.

Alternative considered: store a group's vote on an arbitrary representative card. Rejected because representative changes would silently move votes, distort per-user limits, and make vote identity depend on card ordering.

### Make topic links polymorphic without losing legacy card links

Add a nullable group reference and a topic-label snapshot to action records while retaining `linked_card_id`. New actions set either the group reference, the card reference, or neither for a sprint-wide action. Existing actions keep their card link and acceptance-criteria data. The saved label keeps the action's historical topic understandable even if a group is later renamed or removed. Snapshots expose enough topic identity and label for the UI and report builder to show the linked topic. Keep the active topic timer's existing title and card reference compatible, adding a group reference for group discussions rather than overloading card IDs.

Alternative considered: replace `linked_card_id` with an untyped string. Rejected because it removes referential clarity and makes legacy data ambiguous.

### Keep closure as durable room state and gate all mutations centrally

Add a nullable `closed_at` timestamp to `salas`. The facilitator-only close operation validates that the room is at stage 6, writes the timestamp once, and broadcasts a dedicated closure event with the server timestamp. The server must reject room mutations after closure, covering REST action updates and every WebSocket mutation, not just hiding controls in React. Snapshot and export reads remain available.

Connected clients display the thank-you overlay and count down against the server's `closed_at`; at expiry they clear the auth token/user and return to the unauthenticated screen. On a later visit to a closed room, render the stored stage-6 snapshot read-only without replaying the logout countdown. Retain the room in the browser's room history.

Alternative considered: delete the room at closure. Rejected because closure should preserve the retrospective as history and report source.

### Remove Power-Up behavior at the UI and server boundary

Remove the controls and client event emission, remove the WebSocket activation handler and new event broadcasting, and remove active Power-Up display from the action-stage interface. Keep the table and existing rows to avoid destructive migration. Do not retain an alternate activation path in the server.

### Run the change in four approval-gated implementation stages

1. Empty room name, idempotent first-entry timer start, remove Power-Ups, and remove the acceptance-criteria input for new actions.
2. Group-level voting, aggregation, persistence migration, and vote invalidation when group membership changes.
3. Group-level discussion topics and group/card/sprint action links; show title, topic, due date, and assignees on each action card.
4. Persistent facilitator-controlled closure, connected-client countdown/logout, and read-only history behavior.

For each stage, implement and validate only that stage, report its outcome and any migration impact, then stop. Begin the next stage only after the user explicitly approves proceeding.

## Risks / Trade-offs

- [SQLite migration may encounter malformed or partially migrated legacy vote data] → Run migration steps in a transaction, make them idempotent, retain a pre-deploy backup, and test against representative old-schema databases with duplicate votes in one group.
- [Group membership changes after voting intentionally clear some votes] → Clear only targets whose membership changes and test that unrelated group/card votes and vote allowances remain unchanged.
- [Clients may miss the closure broadcast during a disconnect] → Persist `closed_at`; on reconnect or snapshot load, render the closed read-only summary and calculate whether the countdown is still active rather than reopening the room.
- [Mutation paths may bypass the closure guard] → Centralize closed-room validation in shared mutation entry points and add coverage for both REST and every WebSocket mutation category.
- [Existing action records may contain acceptance criteria] → Preserve the stored column and values; omit the field from new-action UI and avoid destructive schema changes.
- [The timer and closure event are coordinated by one server process] → This matches current in-memory WebSocket room coordination; multi-process deployment remains out of scope.

## Migration Plan

1. Before deployment, rely on the existing deploy backup and verify a restorable SQLite backup exists.
2. At database initialization, apply additive migrations transactionally: add timer-start and closure markers, add action-to-group and active-topic group references, and migrate the vote table/constraints while preserving vote meaning and action history.
3. Deploy application code and run the existing health check plus focused migration/flow tests.
4. If deployment must be rolled back, restore the previous application release. Do not automatically restore the database unless the new schema/data migration is incompatible with the old release; if required, restore the pre-deploy backup while the service is stopped.
5. Keep existing Power-Up and acceptance-criteria records; no destructive historical-data cleanup is part of this change.

## Open Questions

None. The grouped-vote reset rule and post-closure read-only behavior were confirmed during planning.
