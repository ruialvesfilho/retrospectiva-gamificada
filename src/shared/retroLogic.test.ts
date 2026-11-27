import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateStreakMultiplier,
  computeBossHp,
  computeCooperativeBadges,
  generateMarkdownReport,
  redactBoardForUser,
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
    topicTimerTitle: null,
    topicTimerRemainingSec: 480,
    topicTimerRunning: false,
    topicTimerUpdatedAt: 0,
    activeTopicCardId: null,
    bossHp: 0,
    bossMaxHp: 100,
    bossDefeated: true,
    xpEarned: 320,
    createdAt: '2026-11-26',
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
