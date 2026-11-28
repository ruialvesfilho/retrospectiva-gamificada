## 1. Room setup, timer, and action-stage cleanup

- [x] 1.1 Remove the default room name while retaining client and server non-blank validation; verify the create form starts empty and blank API submissions do not create rooms.
- [x] 1.2 Add an idempotent persisted timer-start marker and start the 60-minute timer on the facilitator's first Check-in room load; verify participant joins, reconnects, pauses, and revisits do not reset it.
- [x] 1.3 Remove Power-Up controls, client events, and server activation handling while retaining historical records; verify no activation changes timer, Boss, XP, or history.
- [x] 1.4 Remove the acceptance-criteria field from new-action creation without deleting existing values; verify new actions save and legacy criteria remain intact.
- [x] 1.5 Run `npm test`, `npm run lint`, and `npm run build`; verify all stage 1 behavior and existing flows pass.

**Approval gate:** Report stage 1 changes and validation, then wait for the user's explicit approval before starting stage 2.

## 2. Group-level voting

- [x] 2.1 Add a transactional, repeatable migration from card-only votes to card/group targets; verify standalone votes survive and duplicate votes by a participant within one group become one vote.
- [x] 2.2 Return aggregate group targets and per-participant vote state, and render each group as one voting option with its member cards; verify grouped and ungrouped targets respect vote limits and keyboard voting.
- [x] 2.3 Invalidate votes only for targets affected by a group-membership change after voting exists; verify unrelated targets and totals remain unchanged.
- [x] 2.4 Run migration, voting-limit, aggregation, and regression tests plus `npm run lint` and `npm run build`; verify stage 2 behavior against both fresh and legacy database fixtures.

**Approval gate:** Report stage 2 changes, migration behavior, and validation, then wait for the user's explicit approval before starting stage 3.

## 3. Group discussions and action-plan topics

- [x] 3.1 Present ranked groups as single discussion topics with member-card context and group-aware topic timer selection; verify individual ungrouped cards still work as topics.
- [x] 3.2 Support group, card, and sprint-wide action links with a persisted topic-label snapshot; verify existing card links and historical actions remain readable after migration.
- [x] 3.3 Display each action's title, linked topic, due date, and assignees; verify sprint-wide actions have a clear topic label and old acceptance-criteria data is preserved.
- [x] 3.4 Run grouped-topic/action-link integration tests, `npm test`, `npm run lint`, and `npm run build`; verify summaries and exports remain consistent.

**Approval gate:** Report stage 3 changes, data compatibility, and validation, then wait for the user's explicit approval before starting stage 4.

## 4. Persistent retrospective closure

- [x] 4.1 Persist room closure and add a facilitator-only close operation restricted to stage 6; verify repeated close requests are idempotent and non-facilitators cannot close a room.
- [x] 4.2 Reject every REST and WebSocket room mutation after closure while allowing snapshot and export reads; verify representative mutation paths return an error and stored room data does not change.
- [x] 4.3 Add the close button and synchronized animated thank-you/countdown for connected participants; verify every connected client logs out after 10 seconds.
- [x] 4.4 Keep closed rooms in history and render later visits as read-only summaries without replaying the countdown; verify room listing, snapshot, and export behavior.
- [x] 4.5 Run closure authorization, broadcast, countdown, read-only, and regression tests plus `npm test`, `npm run lint`, and `npm run build`; verify the complete four-stage flow.

**Approval gate:** Report stage 4 changes and final validation. Do not deploy to production unless the user separately requests it.
