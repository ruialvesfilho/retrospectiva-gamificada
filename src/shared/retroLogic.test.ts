import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateStreakMultiplier,
  CLOSURE_COUNTDOWN_SECONDS,
  computeBossHp,
  computeClosureCountdown,
  computeCooperativeBadges,
  computeSessionPacing,
  DEFAULT_ROOM_THRESHOLDS,
  DEFAULT_TOPIC_THRESHOLDS,
  evaluateStageBudgetAlert,
  levelForRemaining,
  normalizeAlertLevel,
  generateMarkdownReport,
  parseAlertThresholds,
  reconcileRemaining,
  redactBoardForUser,
  resolveAlertLevel,
  sortCardsByPriority,
  validateCorporateEmail,
} from './retroLogic.ts';
import type { CardRecord, RoomMetadata } from './retroTypes.ts';

test('validateCorporateEmail accepts configured domain and rejects external domains', () => {
  const ok = validateCorporateEmail('Ana.Dev@SuaEmpresa.com.br ', 'suaempresa.com.br');
  assert.equal(ok.valid, true);
  assert.equal(ok.normalizedEmail, 'ana.dev@suaempresa.com.br');

  const blocked = validateCorporateEmail('hacker@gmail.com', 'suaempresa.com.br');
  assert.equal(blocked.valid, false);
  assert.match(blocked.error ?? '', /domínio corporativo/i);

  const spoofed = validateCorporateEmail('user@evilsuaempresa.com.br', 'suaempresa.com.br');
  assert.equal(spoofed.valid, false);
});

test('redactBoardForUser hides other users card content strictly in stage 2', () => {
  const cards: CardRecord[] = [
    {
      id: 'c1',
      roomId: 'r1',
      columnId: 'build_passing',
      clusterId: null,
      content: 'My own secret note',
      authorEmail: 'me@suaempresa.com.br',
      authorName: 'Me',
      authorAvatar: 'terminal',
      position: 0,
      voteCount: 0,
      userVoted: false,
      createdAt: '2026-11-26',
    },
    {
      id: 'c2',
      roomId: 'r1',
      columnId: 'bugs_hotfixes',
      clusterId: null,
      content: 'Sensitive teammate feedback',
      authorEmail: 'other@suaempresa.com.br',
      authorName: 'Other',
      authorAvatar: 'bug',
      position: 1,
      voteCount: 0,
      userVoted: false,
      createdAt: '2026-11-26',
    },
  ];

  const stage2View = redactBoardForUser(cards, 2, 'me@suaempresa.com.br');
  assert.equal(stage2View[0].content, 'My own secret note');
  assert.equal(stage2View[0].redacted, undefined);
  assert.equal(stage2View[1].content, '');
  assert.equal(stage2View[1].authorEmail, 'hidden');
  assert.equal(stage2View[1].redacted, true);

  const stage3View = redactBoardForUser(cards, 3, 'me@suaempresa.com.br');
  assert.equal(stage3View[1].content, 'Sensitive teammate feedback');
  assert.equal(stage3View[1].redacted, undefined);
});

test('computeBossHp deals progressive damage and defeats boss at stage 6 with actions/ROTI', () => {
  const initial = computeBossHp({
    cardCount: 0,
    clusterCount: 0,
    totalVotes: 0,
    actionCount: 0,
    rotiCount: 0,
    stage: 1,
    powerUpDamage: 0,
    streakMultiplier: 1,
  });
  assert.equal(initial.hp, 100);
  assert.equal(initial.defeated, false);

  const mid = computeBossHp({
    cardCount: 4,
    clusterCount: 2,
    totalVotes: 3,
    actionCount: 1,
    rotiCount: 0,
    stage: 5,
    powerUpDamage: 0,
    streakMultiplier: 2.0,
  });
  assert.ok(mid.hp < 100 && mid.hp > 0);

  const defeated = computeBossHp({
    cardCount: 4,
    clusterCount: 2,
    totalVotes: 3,
    actionCount: 1,
    rotiCount: 1,
    stage: 6,
    powerUpDamage: 0,
    streakMultiplier: 1,
  });
  assert.equal(defeated.hp, 0);
  assert.equal(defeated.defeated, true);
});

test('calculateStreakMultiplier awards 2.0x when >=75% actions completed', () => {
  const res = calculateStreakMultiplier([
    { completed: true },
    { completed: true },
    { completed: true },
    { completed: false },
  ]);
  assert.equal(res.active, true);
  assert.equal(res.multiplier, 2.0);
});

test('sortCardsByPriority and markdown report generation format GitHub/Jira checkboxes', () => {
  const cards: CardRecord[] = [
    {
      id: 'c1',
      roomId: 'r1',
      columnId: 'build_passing',
      clusterId: null,
      content: 'CI pipeline fast',
      authorEmail: 'a@suaempresa.com.br',
      authorName: 'Alice',
      authorAvatar: 'rocket',
      position: 0,
      voteCount: 1,
      userVoted: false,
      createdAt: '2026-11-26',
    },
    {
      id: 'c2',
      roomId: 'r1',
      columnId: 'bugs_hotfixes',
      clusterId: null,
      content: 'Flaky integration test',
      authorEmail: 'b@suaempresa.com.br',
      authorName: 'Bruno',
      authorAvatar: 'bug',
      position: 1,
      voteCount: 5,
      userVoted: false,
      createdAt: '2026-11-26',
    },
  ];
  const sorted = sortCardsByPriority(cards);
  assert.equal(sorted[0].id, 'c2');

  const room: RoomMetadata = {
    id: 'r1',
    name: 'Sprint 42',
    theme: 'deploy',
    stage: 6,
    facilitatorEmail: 'a@suaempresa.com.br',
    previousRoomId: null,
    streakMultiplier: 2.0,
    streakReason: 'Streak 2.0x',
    maxVotesPerUser: 3,
    prepMinutes: 15,
    executionMinutes: 60,
    timerRemainingSec: 1200,
    timerRunning: false,
    timerUpdatedAt: 0,
    stageStartedAt: null,
    topicTimerTitle: null,
    topicTimerRemainingSec: 480,
    topicTimerRunning: false,
    topicTimerUpdatedAt: 0,
    activeTopicCardId: null,
    activeTopicClusterId: null,
    bossHp: 0,
    bossMaxHp: 100,
    bossDefeated: true,
    xpEarned: 320,
    alertConfig: {
      soundEnabled: true,
      stageBudgetAlertsEnabled: true,
      thresholds: { warningSec: 300, urgencySec: 60, finishedSec: 0 },
    },
    timerAlertLevel: 'none',
    topicAlertLevel: 'none',
    createdAt: '2026-11-26',
    closedAt: null,
  };

  const badges = computeCooperativeBadges({
    cards: sorted,
    clusters: [],
    kudos: [],
    actions: [
      {
        id: 'act1',
        roomId: 'r1',
        linkedCardId: 'c2',
        linkedClusterId: null,
        topicLabel: 'Flaky integration test',
        title: 'Isolar testes flaky em container dedicado',
        acceptanceCriteria: '0 falhas intermitentes em 10 runs',
        dueDate: '2026-12-03',
        assignees: ['a@suaempresa.com.br', 'b@suaempresa.com.br'],
        completed: false,
        createdBy: 'a@suaempresa.com.br',
        createdAt: '2026-11-26',
      },
    ],
    participants: [
      {
        email: 'a@suaempresa.com.br',
        name: 'Alice',
        avatar: 'rocket',
        connected: true,
        status: 'ready',
        battery: 90,
        commitMessage: 'feat: deploy',
        clusterMovesCount: 3,
        joinedAt: '2026-11-26',
      },
    ],
  });

  const md = generateMarkdownReport({
    room,
    participants: [],
    cards: sorted,
    clusters: [],
    actions: [
      {
        id: 'act1',
        roomId: 'r1',
        linkedCardId: 'c2',
        linkedClusterId: null,
        topicLabel: 'Flaky integration test',
        title: 'Isolar testes flaky em container dedicado',
        acceptanceCriteria: '0 falhas intermitentes em 10 runs',
        dueDate: '2026-12-03',
        assignees: ['a@suaempresa.com.br', 'b@suaempresa.com.br'],
        completed: false,
        createdBy: 'a@suaempresa.com.br',
        createdAt: '2026-11-26',
      },
    ],
    kudos: [],
    roti: [{ roomId: 'r1', participantEmail: 'a@suaempresa.com.br', score: 5, comment: '', createdAt: '2026-11-26' }],
    badges,
  });

  assert.match(md, /- \[ \] Isolar testes flaky em container dedicado \(@a@suaempresa\.com\.br, @b@suaempresa\.com\.br - Prazo: 2026-12-03\)/);
  assert.match(md, /\(1 voto\) CI pipeline fast/);
});

test('closure countdown stays synchronized with the closure timestamp', () => {
  const closedAt = '2026-11-26T12:00:00.000Z';
  const closedMs = Date.parse(closedAt);

  // Just received the broadcast: full countdown.
  assert.equal(computeClosureCountdown(closedAt, closedMs), CLOSURE_COUNTDOWN_SECONDS);
  // Four seconds later: 6 remaining.
  assert.equal(computeClosureCountdown(closedAt, closedMs + 4000), 6);
  // Late joiner past the window: no countdown replay.
  assert.equal(computeClosureCountdown(closedAt, closedMs + 60_000), 0);
  // Clock skew before the timestamp never exceeds the full countdown.
  assert.equal(computeClosureCountdown(closedAt, closedMs - 5000), CLOSURE_COUNTDOWN_SECONDS);
  // Invalid timestamps fall back to the full countdown instead of NaN.
  assert.equal(computeClosureCountdown('not-a-date'), CLOSURE_COUNTDOWN_SECONDS);
});

test('resolveAlertLevel fires each threshold once and never regresses', () => {
  const th = DEFAULT_ROOM_THRESHOLDS; // warning 300s, urgency 60s, finished 0s

  // Above every threshold: nothing fires.
  assert.equal(resolveAlertLevel(600, th, 'none'), 'none');
  // Crossing the warning band.
  assert.equal(resolveAlertLevel(300, th, 'none'), 'warning');
  assert.equal(resolveAlertLevel(299, th, 'none'), 'warning');
  // Already warned: does not re-fire while inside the same band.
  assert.equal(resolveAlertLevel(280, th, 'warning'), 'none');
  // Crossing into urgency.
  assert.equal(resolveAlertLevel(60, th, 'warning'), 'urgency');
  assert.equal(resolveAlertLevel(59, th, 'urgency'), 'none');
  // Zero fires finished exactly once.
  assert.equal(resolveAlertLevel(0, th, 'urgency'), 'finished');
  assert.equal(resolveAlertLevel(0, th, 'finished'), 'none');
  // A jump straight past multiple thresholds reports the highest crossed level.
  assert.equal(resolveAlertLevel(0, th, 'none'), 'finished');
  assert.equal(resolveAlertLevel(30, th, 'none'), 'urgency');
});

test('resolveAlertLevel honours the topic timer thresholds', () => {
  const th = DEFAULT_TOPIC_THRESHOLDS; // warning 60s, urgency 30s, finished 0s
  assert.equal(resolveAlertLevel(90, th, 'none'), 'none');
  assert.equal(resolveAlertLevel(60, th, 'none'), 'warning');
  assert.equal(resolveAlertLevel(30, th, 'warning'), 'urgency');
  assert.equal(resolveAlertLevel(0, th, 'urgency'), 'finished');
});

test('computeSessionPacing classifies ahead, on pace, at risk and behind', () => {
  const stages = [
    { number: 1, durationMin: 5 },
    { number: 2, durationMin: 10 },
    { number: 3, durationMin: 10 },
  ];

  // Stage 1 fully consumed at 5 min elapsed -> on pace.
  const onPace = computeSessionPacing({ elapsedSec: 300, currentStage: 1, stageElapsedSec: 300, stages });
  assert.equal(onPace.pacing, 'on_pace');
  assert.equal(onPace.stageOverBudget, false);

  // Way faster than the stage budget -> ahead.
  const ahead = computeSessionPacing({ elapsedSec: 60, currentStage: 1, stageElapsedSec: 60, stages });
  assert.equal(ahead.pacing, 'ahead');

  // Slightly over the budget -> at risk (within tolerance).
  const atRisk = computeSessionPacing({ elapsedSec: 320, currentStage: 1, stageElapsedSec: 320, stages });
  assert.equal(atRisk.pacing, 'at_risk');

  // Far over the stage budget -> behind and over budget.
  const behind = computeSessionPacing({ elapsedSec: 600, currentStage: 1, stageElapsedSec: 600, stages });
  assert.equal(behind.pacing, 'behind');
  assert.equal(behind.stageOverBudget, true);
  assert.equal(behind.stageOverBySec, 300);
});

test('parseAlertThresholds validates persisted configuration', () => {
  assert.deepEqual(parseAlertThresholds(null, DEFAULT_ROOM_THRESHOLDS), DEFAULT_ROOM_THRESHOLDS);
  assert.deepEqual(parseAlertThresholds('not json', DEFAULT_ROOM_THRESHOLDS), DEFAULT_ROOM_THRESHOLDS);
  // urgency must be below warning.
  assert.deepEqual(
    parseAlertThresholds('{"warningSec":60,"urgencySec":120}', DEFAULT_ROOM_THRESHOLDS),
    DEFAULT_ROOM_THRESHOLDS,
  );
  assert.deepEqual(parseAlertThresholds('{"warningSec":120,"urgencySec":30}', DEFAULT_ROOM_THRESHOLDS), {
    warningSec: 120,
    urgencySec: 30,
    finishedSec: 0,
  });
});

test('evaluateStageBudgetAlert fires once per stage, only past the budget', () => {
  const stages = [
    { number: 1, durationMin: 5 },
    { number: 2, durationMin: 10 },
  ];

  // Within budget -> silent.
  assert.equal(
    evaluateStageBudgetAlert({
      currentStage: 1,
      stageElapsedSec: 120,
      stages,
      lastAlertedStage: null,
    }),
    null,
  );

  // Exactly at the budget -> silent (must exceed it).
  assert.equal(
    evaluateStageBudgetAlert({
      currentStage: 1,
      stageElapsedSec: 300,
      stages,
      lastAlertedStage: null,
    }),
    null,
  );

  // Past the budget -> fires with the overrun.
  const fired = evaluateStageBudgetAlert({
    currentStage: 1,
    stageElapsedSec: 480,
    stages,
    lastAlertedStage: null,
  });
  assert.deepEqual(fired, { stage: 1, overBySec: 180, budgetSec: 300 });

  // Same stage already alerted -> does not fire again.
  assert.equal(
    evaluateStageBudgetAlert({
      currentStage: 1,
      stageElapsedSec: 600,
      stages,
      lastAlertedStage: 1,
    }),
    null,
  );

  // A different stage can fire on its own budget.
  assert.deepEqual(
    evaluateStageBudgetAlert({
      currentStage: 2,
      stageElapsedSec: 700,
      stages,
      lastAlertedStage: 1,
    }),
    { stage: 2, overBySec: 100, budgetSec: 600 },
  );

  // Disabled by configuration -> never fires.
  assert.equal(
    evaluateStageBudgetAlert({
      currentStage: 1,
      stageElapsedSec: 900,
      stages,
      lastAlertedStage: null,
      enabled: false,
    }),
    null,
  );
});

test('reconcileRemaining anchors the displayed time to the server clock', () => {
  // Paused timers keep the persisted value regardless of elapsed wall time.
  assert.equal(reconcileRemaining(600, false, 1_000, 999_000), 600);

  // Running timers subtract the elapsed time since the anchor.
  assert.equal(reconcileRemaining(600, true, 10_000, 40_000), 570);

  // Never goes negative.
  assert.equal(reconcileRemaining(30, true, 0, 90_000), 30);
  assert.equal(reconcileRemaining(30, true, 10_000, 90_000), 0);
});

test('normalizeAlertLevel discards levels the remaining time no longer justifies', () => {
  const th = DEFAULT_ROOM_THRESHOLDS; // 300 / 60 / 0

  // Plenty of time left: a stale 'urgency' level must be cleared.
  assert.equal(normalizeAlertLevel(3600, th, 'urgency'), 'none');
  assert.equal(normalizeAlertLevel(3600, th, 'finished'), 'none');

  // Inside the warning band: 'warning' is legitimate, higher levels are not.
  assert.equal(normalizeAlertLevel(240, th, 'warning'), 'warning');
  assert.equal(normalizeAlertLevel(240, th, 'finished'), 'warning');

  // Inside the urgency band the persisted urgency level is preserved.
  assert.equal(normalizeAlertLevel(45, th, 'urgency'), 'urgency');

  // A level lower than warranted is upgraded by the caller, not downgraded here.
  assert.equal(normalizeAlertLevel(45, th, 'none'), 'none');

  assert.equal(levelForRemaining(3600, th), 'none');
  assert.equal(levelForRemaining(300, th), 'warning');
  assert.equal(levelForRemaining(60, th), 'urgency');
  assert.equal(levelForRemaining(0, th), 'finished');
});
