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
  resolveVoteTotals,
  selectActionTopics,
  sortCardsByPriority,
  applyPresenceToSnapshot,
  shouldApplySnapshotRevision,
  validateCorporateEmail,
} from './retroLogic.ts';
import type { CardRecord, ClusterRecord, RoomMetadata, VoteTargetRecord } from './retroTypes.ts';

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
    facilitatorUserId: null,
    organizationId: null,
    squadId: null,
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

test('selectActionTopics keeps only topics with at least one vote', () => {
  const makeCard = (
    id: string,
    voteCount: number,
    position: number,
    clusterId: string | null = null,
  ): CardRecord => ({
    id,
    roomId: 'room-1',
    columnId: 'bugs_hotfixes',
    clusterId,
    content: `Card ${id}`,
    authorEmail: 'a@x.com',
    authorName: 'A',
    authorAvatar: 'rocket',
    position,
    voteCount,
    userVoted: false,
    createdAt: '2026-01-01T00:00:00.000Z',
  });

  const makeCluster = (id: string, position: number): ClusterRecord => ({
    id,
    roomId: 'room-1',
    columnId: 'bugs_hotfixes',
    title: `Grupo ${id}`,
    position,
    createdBy: 'a@x.com',
    createdAt: '2026-01-01T00:00:00.000Z',
  });

  const makeTarget = (
    id: string,
    type: 'card' | 'cluster',
    voteCount: number,
  ): VoteTargetRecord => ({
    id,
    type,
    label: `Target ${id}`,
    columnId: 'bugs_hotfixes',
    cardIds: [id],
    voteCount,
    userVoted: false,
  });

  // Ungrouped cards: zero, one and two votes.
  const zeroVotes = makeCard('c-zero', 0, 0);
  const oneVote = makeCard('c-one', 1, 1);
  const twoVotes = makeCard('c-two', 2, 2);

  // A group whose member cards read voteCount 0, but the group itself got votes.
  const groupMemberA = makeCard('g-a', 0, 3, 'cl-1');
  const groupMemberB = makeCard('g-b', 0, 4, 'cl-1');
  const votedGroup = makeCluster('cl-1', 0);

  // A group nobody voted for.
  const idleMember = makeCard('g-c', 0, 5, 'cl-2');
  const idleGroup = makeCluster('cl-2', 1);

  const cards = [zeroVotes, oneVote, twoVotes, groupMemberA, groupMemberB, idleMember];
  const clusters = [votedGroup, idleGroup];
  const voteTargets = [
    makeTarget('c-one', 'card', 1),
    makeTarget('c-two', 'card', 2),
    makeTarget('cl-1', 'cluster', 2),
  ];

  const result = selectActionTopics({ cards, clusters, voteTargets });

  // Ungrouped cards: zero votes excluded, 1 and 2 votes included, ranked desc.
  assert.deepEqual(
    result.cards.map((c) => c.id),
    ['c-two', 'c-one'],
  );
  assert.equal(
    result.cards.some((c) => c.id === 'c-zero'),
    false,
    'card with zero votes must be excluded',
  );

  // Grouped cards never appear individually.
  assert.equal(
    result.cards.some((c) => c.clusterId !== null),
    false,
    'grouped cards must not be listed individually',
  );

  // Only the voted group qualifies, and its total comes from the vote target.
  assert.equal(result.clusters.length, 1);
  assert.equal(result.clusters[0].cluster.id, 'cl-1');
  assert.equal(result.clusters[0].voteTotal, 2);
  assert.deepEqual(
    result.clusters[0].members.map((c) => c.id),
    ['g-a', 'g-b'],
  );
  assert.equal(
    result.clusters.some((c) => c.cluster.id === 'cl-2'),
    false,
    'group with zero votes must be excluded',
  );

  // The group total is NOT the sum of member card voteCounts (which is 0).
  const memberSum = result.clusters[0].members.reduce((s, c) => s + c.voteCount, 0);
  assert.equal(memberSum, 0, 'member cards carry no individual votes');
  assert.equal(result.clusters[0].voteTotal, 2, 'group total comes from the vote target');

  assert.equal(result.hasVotedTopics, true);
});

test('selectActionTopics returns an empty selection when nothing was voted', () => {
  const card: CardRecord = {
    id: 'c-zero',
    roomId: 'room-1',
    columnId: 'bugs_hotfixes',
    clusterId: null,
    content: 'Sem votos',
    authorEmail: 'a@x.com',
    authorName: 'A',
    authorAvatar: 'rocket',
    position: 0,
    voteCount: 0,
    userVoted: false,
    createdAt: '2026-01-01T00:00:00.000Z',
  };
  const member: CardRecord = { ...card, id: 'g-a', clusterId: 'cl-1', position: 1 };
  const cluster: ClusterRecord = {
    id: 'cl-1',
    roomId: 'room-1',
    columnId: 'bugs_hotfixes',
    title: 'Grupo sem votos',
    position: 0,
    createdBy: 'a@x.com',
    createdAt: '2026-01-01T00:00:00.000Z',
  };

  const result = selectActionTopics({
    cards: [card, member],
    clusters: [cluster],
    voteTargets: [],
  });

  assert.deepEqual(result.cards, []);
  assert.deepEqual(result.clusters, []);
  assert.equal(result.hasVotedTopics, false);
});

test('selectActionTopics excludes a group with no vote target entry', () => {
  const member: CardRecord = {
    id: 'g-a',
    roomId: 'room-1',
    columnId: 'bugs_hotfixes',
    clusterId: 'cl-1',
    content: 'Membro',
    authorEmail: 'a@x.com',
    authorName: 'A',
    authorAvatar: 'rocket',
    position: 0,
    voteCount: 0,
    userVoted: false,
    createdAt: '2026-01-01T00:00:00.000Z',
  };
  const cluster: ClusterRecord = {
    id: 'cl-1',
    roomId: 'room-1',
    columnId: 'bugs_hotfixes',
    title: 'Grupo',
    position: 0,
    createdBy: 'a@x.com',
    createdAt: '2026-01-01T00:00:00.000Z',
  };

  // voteTargets omits the group entirely (nobody voted).
  const result = selectActionTopics({
    cards: [member],
    clusters: [cluster],
    voteTargets: [],
  });

  assert.equal(result.clusters.length, 0);
  assert.equal(result.hasVotedTopics, false);
});

const buildCard = (
  id: string,
  content: string,
  position: number,
  voteCount: number,
  columnId = 'bugs_hotfixes',
  clusterId: string | null = null,
  authorEmail = 'a@x.com',
): CardRecord => ({
  id,
  roomId: 'room-1',
  columnId,
  clusterId,
  content,
  authorEmail,
  authorName: authorEmail.split('@')[0],
  authorAvatar: 'rocket',
  position,
  voteCount,
  userVoted: false,
  createdAt: '2026-01-01T00:00:00.000Z',
});

const buildCluster = (
  id: string,
  title: string,
  position: number,
  columnId = 'bugs_hotfixes',
): ClusterRecord => ({
  id,
  roomId: 'room-1',
  columnId,
  title,
  position,
  createdBy: 'a@x.com',
  createdAt: '2026-01-01T00:00:00.000Z',
});

const buildTarget = (
  id: string,
  type: 'card' | 'cluster',
  voteCount: number,
  cardIds: string[] = [],
  columnId = 'bugs_hotfixes',
): VoteTargetRecord => ({
  id,
  type,
  label: `Target ${id}`,
  columnId,
  cardIds: cardIds.length > 0 ? cardIds : [id],
  voteCount,
  userVoted: false,
});

const buildRoom = (): RoomMetadata => ({
  id: 'room-1',
  name: 'Sprint 42',
  theme: 'deploy',
  stage: 6,
  facilitatorUserId: null,
    organizationId: null,
    squadId: null,
    facilitatorEmail: 'a@x.com',
  previousRoomId: null,
  streakMultiplier: 1,
  streakReason: 'Streak 1.0x',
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
  createdAt: '2026-01-01T00:00:00.000Z',
  closedAt: null,
});

test('resolveVoteTotals gives grouped cards their group total and keeps loose cards', () => {
  const cards = [
    buildCard('m1', 'aaa', 0, 0, 'bugs_hotfixes', 'cl-1'),
    buildCard('m2', 'bbb', 1, 0, 'bugs_hotfixes', 'cl-1'),
    buildCard('loose-voted', 'card solto votado', 2, 2),
    buildCard('loose-legacy', 'card solto sem alvo', 3, 1),
  ];
  const voteTargets = [
    buildTarget('cl-1', 'cluster', 3, ['m1', 'm2']),
    buildTarget('loose-voted', 'card', 2),
  ];

  const { cardTotals, clusterTotals } = resolveVoteTotals({ cards, voteTargets });

  // Members inherit the group total instead of their persisted zero.
  assert.equal(cardTotals.get('m1'), 3);
  assert.equal(cardTotals.get('m2'), 3);
  assert.equal(clusterTotals.get('cl-1'), 3);
  assert.equal(clusterTotals.has('m1'), false, 'member cards are not groups');

  // Loose card reads its own target total.
  assert.equal(cardTotals.get('loose-voted'), 2);

  // A loose card without a target falls back to its persisted count.
  assert.equal(cardTotals.get('loose-legacy'), 1);
});

test('resolveVoteTotals keeps a group total separate from loose card totals', () => {
  const cards = [
    buildCard('m1', 'membro', 0, 0, 'bugs_hotfixes', 'cl-1'),
    buildCard('loose', 'solto', 1, 1),
  ];
  const voteTargets = [
    buildTarget('cl-1', 'cluster', 1, ['m1']),
    buildTarget('loose', 'card', 1),
  ];

  const { cardTotals, clusterTotals } = resolveVoteTotals({ cards, voteTargets });

  assert.equal(clusterTotals.size, 1);
  assert.equal(clusterTotals.get('cl-1'), 1);
  // Same numeric value, but the entries stay independent.
  assert.equal(cardTotals.get('m1'), 1);
  assert.equal(cardTotals.get('loose'), 1);
});

test('markdown report renders a group once with its own total and nested members', () => {
  const cards = [
    buildCard('m1', 'aaa', 0, 0, 'bugs_hotfixes', 'cl-1'),
    buildCard('m2', 'bbb', 1, 0, 'bugs_hotfixes', 'cl-1'),
  ];
  const clusters = [buildCluster('cl-1', 'Grupo Temático #1', 0)];
  const voteTargets = [buildTarget('cl-1', 'cluster', 1, ['m1', 'm2'])];

  const md = generateMarkdownReport({
    room: buildRoom(),
    participants: [],
    cards,
    clusters,
    actions: [],
    kudos: [],
    roti: [],
    badges: [],
    voteTargets,
  });

  assert.match(md, /^- \(1 voto\) \[Grupo Temático #1\]$/m);
  assert.match(md, /^ {2}- aaa$/m);
  assert.match(md, /^ {2}- bbb$/m);
  // Members are never listed as their own zero-vote topics.
  assert.doesNotMatch(md, /^- \(0 votos\) aaa$/m);
  assert.doesNotMatch(md, /^- \(0 votos\) bbb$/m);
});

test('markdown report orders groups and loose cards by total, descending', () => {
  const cards = [
    buildCard('m1', 'membro do grupo', 0, 0, 'bugs_hotfixes', 'cl-1'),
    buildCard('loose', 'card solto mais votado', 1, 3),
  ];
  const clusters = [buildCluster('cl-1', 'Grupo Um Voto', 0)];
  const voteTargets = [
    buildTarget('cl-1', 'cluster', 1, ['m1']),
    buildTarget('loose', 'card', 3),
  ];

  const md = generateMarkdownReport({
    room: buildRoom(),
    participants: [],
    cards,
    clusters,
    actions: [],
    kudos: [],
    roti: [],
    badges: [],
    voteTargets,
  });

  const looseIndex = md.indexOf('- (3 votos) card solto mais votado');
  const groupIndex = md.indexOf('- (1 voto) [Grupo Um Voto]');
  assert.ok(looseIndex >= 0, 'loose card topic must be present');
  assert.ok(groupIndex >= 0, 'group topic must be present');
  assert.ok(
    looseIndex < groupIndex,
    'higher-voted loose card must come before the group',
  );
});

test('sortCardsByPriority uses the resolved group total when provided', () => {
  const cards = [
    buildCard('m1', 'membro do grupo', 0, 0, 'bugs_hotfixes', 'cl-1'),
    buildCard('loose', 'card solto', 1, 2),
  ];
  const voteTargets = [
    buildTarget('cl-1', 'cluster', 5, ['m1']),
    buildTarget('loose', 'card', 2),
  ];
  const { cardTotals } = resolveVoteTotals({ cards, voteTargets });

  const sorted = sortCardsByPriority(cards, cardTotals);
  assert.equal(
    sorted[0].id,
    'm1',
    'grouped card must sort by its group total, not its zeroed voteCount',
  );

  // Without totals the legacy behaviour is preserved.
  const legacySorted = sortCardsByPriority(cards);
  assert.equal(legacySorted[0].id, 'loose');
});

test('architect badge goes to the most voted group over a loose card', () => {
  const cards = [
    buildCard('m1', 'membro 1', 0, 0, 'bugs_hotfixes', 'cl-1', 'group-author@x.com'),
    buildCard('m2', 'membro 2', 1, 0, 'bugs_hotfixes', 'cl-1', 'other@x.com'),
    buildCard('loose', 'card solto', 2, 2, 'bugs_hotfixes', null, 'loose-author@x.com'),
  ];
  const clusters = [buildCluster('cl-1', 'Grupo Vencedor', 0)];
  const voteTargets = [
    buildTarget('cl-1', 'cluster', 4, ['m1', 'm2']),
    buildTarget('loose', 'card', 2),
  ];

  const badges = computeCooperativeBadges({
    cards,
    clusters,
    kudos: [],
    actions: [],
    participants: [],
    voteTargets,
  });

  const architect = badges.find((b) => b.id === 'architect');
  assert.ok(architect);
  assert.equal(architect.winnerEmail, 'group-author@x.com');
  assert.equal(architect.metricLabel, '4 votos');
});

test('shouldApplySnapshotRevision aplica só revisões mais novas (sem revisão sempre aplica)', () => {
  assert.equal(shouldApplySnapshotRevision(null, 1), true);
  assert.equal(shouldApplySnapshotRevision(undefined, 1), true);
  assert.equal(shouldApplySnapshotRevision(5, 6), true);
  assert.equal(shouldApplySnapshotRevision(5, 5), false);
  assert.equal(shouldApplySnapshotRevision(6, 5), false);
  assert.equal(shouldApplySnapshotRevision(5, undefined), true);
  assert.equal(shouldApplySnapshotRevision(null, undefined), true);
});

test('applyPresenceToSnapshot funde presença só no participante correspondente', () => {
  const snapshot = {
    participants: [
      { email: 'a@empresa.com', status: 'idle' as const },
      { email: 'b@empresa.com', status: 'ready' as const },
    ],
  };
  const updated = applyPresenceToSnapshot(snapshot, 'a@empresa.com', 'typing');
  assert.notEqual(updated, snapshot);
  assert.equal(updated.participants[0].status, 'typing');
  assert.equal(updated.participants[1], snapshot.participants[1]);
  // Sem mudança ou participante desconhecido: mesma referência.
  assert.equal(applyPresenceToSnapshot(updated, 'a@empresa.com', 'typing'), updated);
  assert.equal(applyPresenceToSnapshot(snapshot, 'ninguem@empresa.com', 'typing'), snapshot);
});
