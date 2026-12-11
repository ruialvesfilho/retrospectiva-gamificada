import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { initDatabase } from '../database.ts';
import { DatabaseSync } from 'node:sqlite';
import {
  createActionItem,
  createCard,
  addKudos,
  moveOrClusterCard,
  renameCluster,
  toggleVote,
} from './boardService.ts';
import {
  assertRoomOpen,
  closeRoom,
  controlExecutionTimer,
  controlTopicTimer,
  createRoom,
  deleteRoom,
  ensureRoomTimerStartedOnFirstEntry,
  evaluateStageBudgetAlerts,
  evaluateTimerAlerts,
  getRoomSnapshot,
  isRoomClosed,
  joinOrUpdateParticipant,
  listRooms,
  setRoomStage,
  submitRotiVote,
  updateAlertConfig,
} from './roomService.ts';
import type { UserProfile } from '../../src/shared/retroTypes.ts';

function makeTempDb() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'retrolabs-test-'));
  const dbPath = path.join(tmpDir, 'test.db');
  return initDatabase(dbPath);
}

const alice: UserProfile = {
  email: 'alice@suaempresa.com.br',
  name: 'Alice',
  avatar: 'rocket',
  domain: 'suaempresa.com.br',
};

const bob: UserProfile = {
  email: 'bob@suaempresa.com.br',
  name: 'Bob',
  avatar: 'terminal',
  domain: 'suaempresa.com.br',
};

/**
 * Fixture explicita da sprint anterior: sala com 2/2 acoes concluidas,
 * equivalente ao antigo seed de demonstracao que o banco nao cria mais.
 */
function seedCompletedPreviousSprint(db: DatabaseSync): string {
  const prev = createRoom(
    { name: 'Sprint 41 — fixture', theme: 'deploy', facilitator: alice },
    db,
  );
  const now = new Date().toISOString();
  const insertAction = db.prepare(`
    INSERT INTO plano_acao (
      id, sala_id, linked_card_id, title, acceptance_criteria, due_date,
      assignees_json, completed, created_by, created_at
    ) VALUES (?, ?, null, ?, ?, ?, ?, 1, ?, ?)
  `);
  insertAction.run('act-fixture-1', prev.id, 'Acao concluida 1', '', '2026-11-20', JSON.stringify([alice.email]), alice.email, now);
  insertAction.run('act-fixture-2', prev.id, 'Acao concluida 2', '', '2026-11-22', JSON.stringify([alice.email]), alice.email, now);
  return prev.id;
}

test('end-to-end room privacy, clustering, anonymous voting limits, and streak multiplier', () => {
  const db = makeTempDb();

  // Previous sprint fixture has 2/2 completed actions -> 2.0x streak!
  const previousRoomId = seedCompletedPreviousSprint(db);
  const room = createRoom(
    {
      name: 'Sprint 42 — Core',
      theme: 'deploy',
      previousRoomId,
      maxVotesPerUser: 2,
      facilitator: alice,
    },
    db,
  );
  assert.equal(room.streakMultiplier, 2.0);

  joinOrUpdateParticipant(room.id, bob, true, db);
  addKudos(room.id, alice, bob.email, 'Apoio no deploy', 'Ajudou a investigar o alerta.', db);
  setRoomStage(room.id, alice.email, 2, db);

  const c1 = createCard(room.id, alice, 'build_passing', 'Deploy canary sem downtime', db);
  const c2 = createCard(room.id, bob, 'bugs_hotfixes', 'Flaky E2E no pipeline', db);

  // Stage 2 privacy: Bob cannot see Alice's card text
  const bobStage2 = getRoomSnapshot(room.id, bob.email, db)!;
  const aliceCardForBob = bobStage2.cards.find((c) => c.id === c1)!;
  const bobCardForBob = bobStage2.cards.find((c) => c.id === c2)!;
  assert.equal(aliceCardForBob.redacted, true);
  assert.equal(aliceCardForBob.content, '');
  assert.equal(bobCardForBob.redacted, undefined);
  assert.equal(bobCardForBob.content, 'Flaky E2E no pipeline');

  // Stage 3 reveal & clustering
  setRoomStage(room.id, alice.email, 3, db);
  const c3 = createCard(room.id, alice, 'bugs_hotfixes', 'Timeout no runner CI', db);
  moveOrClusterCard(
    room.id,
    alice.email,
    { cardId: c3, targetColumnId: 'bugs_hotfixes', mergeWithCardId: c2 },
    db,
  );
  const stage3Snap = getRoomSnapshot(room.id, bob.email, db)!;
  assert.equal(stage3Snap.clusters.length, 1);
  assert.equal(stage3Snap.cards.find((c) => c.id === c1)!.redacted, undefined);

  // Stage 4 anonymous voting limits (grouped cards vote as one target)
  setRoomStage(room.id, alice.email, 4, db);
  const clusterId = getRoomSnapshot(room.id, alice.email, db)!.clusters[0].id;
  toggleVote(room.id, bob.email, 'cluster', clusterId, db);
  toggleVote(room.id, bob.email, 'card', c1, db);
  // c2 is inside the group, so it is not individually votable.
  assert.throws(
    () => toggleVote(room.id, bob.email, 'card', c2, db),
    /Vote no grupo ao qual o card pertence/,
  );
  // A third distinct target exceeds the 2-vote limit.
  const c4 = createCard(room.id, alice, 'build_passing', 'Card extra fora do grupo', db);
  assert.throws(
    () => toggleVote(room.id, bob.email, 'card', c4, db),
    /Limite de 2 votos/,
  );

  const afterVote = getRoomSnapshot(room.id, alice.email, db)!;
  const clusterTarget = afterVote.voteTargets.find((t) => t.id === clusterId)!;
  assert.equal(clusterTarget.type, 'cluster');
  assert.equal(clusterTarget.voteCount, 1);
  assert.deepEqual(new Set(clusterTarget.cardIds), new Set([c2, c3]));
  const cardTarget = afterVote.voteTargets.find((t) => t.id === c1)!;
  assert.equal(cardTarget.type, 'card');
  assert.equal(cardTarget.voteCount, 1);

  // Stage 5 multi-assignee action + Stage 6 ROTI & Boss defeat
  setRoomStage(room.id, alice.email, 5, db);
  createActionItem(
    room.id,
    alice.email,
    {
      title: 'Cache de dependencias no runner',
      dueDate: '2026-12-05',
      assignees: [alice.email, bob.email],
      linkedCardId: c2,
    },
    db,
  );

  setRoomStage(room.id, alice.email, 6, db);
  submitRotiVote(room.id, bob.email, 5, 'Ótima retro', db);

  const finalSnap = getRoomSnapshot(room.id, alice.email, db)!;
  assert.equal(finalSnap.room.bossDefeated, true);
  assert.equal(finalSnap.room.bossHp, 0);
  assert.equal(finalSnap.actions[0].assignees.length, 2);

  assert.equal(deleteRoom(room.id, bob.email, db), 'forbidden');
  assert.equal(deleteRoom(room.id, alice.email, db), 'deleted');
  assert.equal(deleteRoom(room.id, alice.email, db), 'not_found');
  for (const table of [
    'participantes',
    'kudos',
    'clusters',
    'cards',
    'votos',
    'plano_acao',
    'roti_votos',
    'power_ups',
  ]) {
    const row = db.prepare(`SELECT COUNT(*) AS count FROM ${table} WHERE sala_id = ?`).get(room.id) as {
      count: number;
    };
    assert.equal(row.count, 0, `${table} should be cascaded when room is deleted`);
  }
});

test('room creation rejects blank names', () => {
  const db = makeTempDb();
  assert.throws(
    () => createRoom({ name: '   ', theme: 'deploy', facilitator: alice }, db),
    /Dê um nome para a retrospectiva/,
  );
  const count = (db.prepare('SELECT COUNT(*) AS c FROM salas').get() as { c: number }).c;
  assert.equal(count, 0, 'no room should exist after a rejected creation on an empty database');
});

test('room timer starts once on facilitator first Check-in entry and never restarts', () => {
  const db = makeTempDb();
  const room = createRoom({ name: 'Sprint 43', theme: 'deploy', facilitator: alice }, db);
  joinOrUpdateParticipant(room.id, bob, true, db);

  // Participant entry does not start the timer.
  assert.equal(ensureRoomTimerStartedOnFirstEntry(room.id, bob.email, db), false);
  let row = db.prepare('SELECT timer_started_at, timer_running FROM salas WHERE id = ?').get(room.id) as {
    timer_started_at: number | null;
    timer_running: number;
  };
  assert.equal(row.timer_started_at, null);
  assert.equal(row.timer_running, 0);

  // Facilitator first entry starts it.
  assert.equal(ensureRoomTimerStartedOnFirstEntry(room.id, alice.email, db), true);
  row = db.prepare('SELECT timer_started_at, timer_running FROM salas WHERE id = ?').get(room.id) as {
    timer_started_at: number | null;
    timer_running: number;
  };
  assert.ok(row.timer_started_at !== null);
  assert.equal(row.timer_running, 1);

  // Pause then revisit must not restart.
  db.prepare('UPDATE salas SET timer_running = 0 WHERE id = ?').run(room.id);
  assert.equal(ensureRoomTimerStartedOnFirstEntry(room.id, alice.email, db), false);
  const after = db.prepare('SELECT timer_running FROM salas WHERE id = ?').get(room.id) as {
    timer_running: number;
  };
  assert.equal(after.timer_running, 0, 'paused timer must stay paused on revisit');
});

test('Power-Up activations are no longer processed by the server', () => {
  const db = makeTempDb();
  const room = createRoom({ name: 'Sprint 44', theme: 'deploy', facilitator: alice }, db);
  const before = getRoomSnapshot(room.id, alice.email, db)!;
  // Historical records are still exposed read-only.
  assert.ok(Array.isArray(before.powerUps));
  const powerUpCount = (
    db.prepare('SELECT COUNT(*) AS c FROM power_ups WHERE sala_id = ?').get(room.id) as { c: number }
  ).c;
  assert.equal(powerUpCount, 0);
});

test('legacy card-only votes migrate to group/card targets and collapse duplicates', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'retrolabs-legacy-'));
  const dbPath = path.join(tmpDir, 'legacy.db');

  // Build a legacy database with the old card-only votos schema.
  const legacy = new DatabaseSync(dbPath);
  legacy.exec('PRAGMA foreign_keys=ON;');
  legacy.exec(`
    CREATE TABLE salas (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, theme TEXT NOT NULL DEFAULT 'deploy',
      stage INTEGER NOT NULL DEFAULT 4, facilitator_email TEXT NOT NULL, previous_room_id TEXT,
      streak_multiplier REAL NOT NULL DEFAULT 1.0, streak_reason TEXT NOT NULL DEFAULT '',
      max_votes_per_user INTEGER NOT NULL DEFAULT 3, prep_minutes INTEGER NOT NULL DEFAULT 15,
      execution_minutes INTEGER NOT NULL DEFAULT 60, timer_remaining_sec INTEGER NOT NULL DEFAULT 3600,
      timer_running INTEGER NOT NULL DEFAULT 0, timer_updated_at INTEGER NOT NULL DEFAULT 0,
      topic_timer_title TEXT, topic_timer_remaining_sec INTEGER NOT NULL DEFAULT 480,
      topic_timer_running INTEGER NOT NULL DEFAULT 0, topic_timer_updated_at INTEGER NOT NULL DEFAULT 0,
      active_topic_card_id TEXT, boss_hp INTEGER NOT NULL DEFAULT 100, boss_max_hp INTEGER NOT NULL DEFAULT 100,
      boss_defeated INTEGER NOT NULL DEFAULT 0, power_up_damage INTEGER NOT NULL DEFAULT 0,
      xp_earned INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL
    );
    CREATE TABLE cards (
      id TEXT PRIMARY KEY, sala_id TEXT NOT NULL, column_id TEXT NOT NULL, cluster_id TEXT,
      content TEXT NOT NULL, author_email TEXT NOT NULL, author_name TEXT NOT NULL,
      author_avatar TEXT NOT NULL DEFAULT 'terminal', position INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE TABLE clusters (
      id TEXT PRIMARY KEY, sala_id TEXT NOT NULL, column_id TEXT NOT NULL, title TEXT NOT NULL,
      position INTEGER NOT NULL DEFAULT 0, created_by TEXT NOT NULL, created_at TEXT NOT NULL
    );
    CREATE TABLE votos (
      id TEXT PRIMARY KEY, sala_id TEXT NOT NULL, card_id TEXT NOT NULL,
      participante_email TEXT NOT NULL, created_at TEXT NOT NULL,
      UNIQUE(card_id, participante_email)
    );
  `);
  const now = new Date().toISOString();
  legacy.prepare(`INSERT INTO salas (id, name, facilitator_email, created_at) VALUES ('legacy-room', 'Legacy', ?, ?)`).run(
    'alice@suaempresa.com.br',
    now,
  );
  legacy.prepare(`INSERT INTO clusters (id, sala_id, column_id, title, created_by, created_at) VALUES ('grp1','legacy-room','bugs_hotfixes','Grupo 1',?,?)`).run('alice@suaempresa.com.br', now);
  legacy.prepare(`INSERT INTO cards (id, sala_id, column_id, cluster_id, content, author_email, author_name, created_at) VALUES ('cA','legacy-room','bugs_hotfixes','grp1','A',?,?,?)`).run('alice@suaempresa.com.br', 'Alice', now);
  legacy.prepare(`INSERT INTO cards (id, sala_id, column_id, cluster_id, content, author_email, author_name, created_at) VALUES ('cB','legacy-room','bugs_hotfixes','grp1','B',?,?,?)`).run('alice@suaempresa.com.br', 'Alice', now);
  legacy.prepare(`INSERT INTO cards (id, sala_id, column_id, cluster_id, content, author_email, author_name, created_at) VALUES ('cC','legacy-room','build_passing',NULL,'C',?,?,?)`).run('alice@suaempresa.com.br', 'Alice', now);
  // Bob voted on two cards in the same group plus one standalone card.
  legacy.prepare(`INSERT INTO votos (id, sala_id, card_id, participante_email, created_at) VALUES ('v1','legacy-room','cA',?,?)`).run('bob@suaempresa.com.br', '2026-01-01T00:00:01Z');
  legacy.prepare(`INSERT INTO votos (id, sala_id, card_id, participante_email, created_at) VALUES ('v2','legacy-room','cB',?,?)`).run('bob@suaempresa.com.br', '2026-01-01T00:00:02Z');
  legacy.prepare(`INSERT INTO votos (id, sala_id, card_id, participante_email, created_at) VALUES ('v3','legacy-room','cC',?,?)`).run('bob@suaempresa.com.br', '2026-01-01T00:00:03Z');
  legacy.close();

  // Initializing the database runs the additive/transactional migration.
  const db = initDatabase(dbPath);
  const cols = (db.prepare('PRAGMA table_info(votos)').all() as Array<{ name: string }>).map((c) => c.name);
  assert.ok(cols.includes('target_type'));
  assert.ok(cols.includes('target_id'));
  assert.ok(!cols.includes('card_id'));

  const groupVotes = db
    .prepare("SELECT COUNT(*) AS c FROM votos WHERE sala_id='legacy-room' AND target_type='cluster' AND target_id='grp1'")
    .get() as { c: number };
  assert.equal(groupVotes.c, 1, 'duplicate group votes collapse to one');

  const cardVotes = db
    .prepare("SELECT COUNT(*) AS c FROM votos WHERE sala_id='legacy-room' AND target_type='card' AND target_id='cC'")
    .get() as { c: number };
  assert.equal(cardVotes.c, 1, 'standalone card vote survives');

  const usedByBob = db
    .prepare("SELECT COUNT(*) AS c FROM votos WHERE sala_id='legacy-room' AND participante_email='bob@suaempresa.com.br'")
    .get() as { c: number };
  assert.equal(usedByBob.c, 2);
});

test('group membership changes invalidate only affected target votes', () => {
  const db = makeTempDb();
  const room = createRoom({ name: 'Sprint 45', theme: 'deploy', maxVotesPerUser: 5, facilitator: alice }, db);
  setRoomStage(room.id, alice.email, 3, db);
  const c1 = createCard(room.id, alice, 'build_passing', 'Card um', db);
  const c2 = createCard(room.id, alice, 'build_passing', 'Card dois', db);
  const c3 = createCard(room.id, alice, 'build_passing', 'Card tres', db);

  // Group c2 + c3.
  moveOrClusterCard(room.id, alice.email, { cardId: c3, targetColumnId: 'build_passing', mergeWithCardId: c2 }, db);
  const clusterId = getRoomSnapshot(room.id, alice.email, db)!.clusters[0].id;

  setRoomStage(room.id, alice.email, 4, db);
  toggleVote(room.id, alice.email, 'card', c1, db);
  toggleVote(room.id, alice.email, 'cluster', clusterId, db);

  let snap = getRoomSnapshot(room.id, alice.email, db)!;
  assert.equal(snap.voteTargets.find((t) => t.id === c1)!.voteCount, 1);
  assert.equal(snap.voteTargets.find((t) => t.id === clusterId)!.voteCount, 1);

  // Add c1 into the group: only the affected card + cluster votes clear.
  moveOrClusterCard(room.id, alice.email, { cardId: c1, targetColumnId: 'build_passing', targetClusterId: clusterId }, db);

  snap = getRoomSnapshot(room.id, alice.email, db)!;
  assert.equal(snap.voteTargets.find((t) => t.id === clusterId)!.voteCount, 0);
  assert.equal(snap.voteTargets.find((t) => t.id === c1), undefined, 'c1 is now part of the group');
  assert.equal(snap.remainingVotes, 5, 'all affected votes were released');
});

test('action links support group, card, and sprint-wide topics with label snapshots', () => {
  const db = makeTempDb();
  const room = createRoom({ name: 'Sprint 46', theme: 'deploy', facilitator: alice }, db);
  setRoomStage(room.id, alice.email, 3, db);

  const c1 = createCard(room.id, alice, 'build_passing', 'Card solto', db);
  const c2 = createCard(room.id, alice, 'bugs_hotfixes', 'Bug agrupado A', db);
  const c3 = createCard(room.id, alice, 'bugs_hotfixes', 'Bug agrupado B', db);
  moveOrClusterCard(room.id, alice.email, { cardId: c3, targetColumnId: 'bugs_hotfixes', mergeWithCardId: c2 }, db);
  const clusterId = getRoomSnapshot(room.id, alice.email, db)!.clusters[0].id;
  renameCluster(room.id, clusterId, 'Grupo de Bugs', db);

  // Group-linked action snapshots the group title.
  const groupAction = createActionItem(
    room.id,
    alice.email,
    { title: 'Ação do grupo', dueDate: '2026-12-10', assignees: [alice.email], linkedClusterId: clusterId },
    db,
  );
  // Card-linked action snapshots the card content.
  const cardAction = createActionItem(
    room.id,
    alice.email,
    { title: 'Ação do card', dueDate: '2026-12-11', assignees: [alice.email], linkedCardId: c1 },
    db,
  );
  // Sprint-wide action has no topic.
  const sprintAction = createActionItem(
    room.id,
    alice.email,
    { title: 'Ação da sprint', dueDate: '2026-12-12', assignees: [alice.email] },
    db,
  );

  // Renaming the group later must not rewrite the historical label snapshot.
  renameCluster(room.id, clusterId, 'Grupo Renomeado', db);

  const snap = getRoomSnapshot(room.id, alice.email, db)!;
  const byId = new Map(snap.actions.map((a) => [a.id, a]));
  assert.equal(byId.get(groupAction)!.linkedClusterId, clusterId);
  assert.equal(byId.get(groupAction)!.linkedCardId, null);
  assert.equal(byId.get(groupAction)!.topicLabel, 'Grupo de Bugs');
  assert.equal(byId.get(cardAction)!.linkedCardId, c1);
  assert.equal(byId.get(cardAction)!.topicLabel, 'Card solto');
  assert.equal(byId.get(sprintAction)!.linkedCardId, null);
  assert.equal(byId.get(sprintAction)!.linkedClusterId, null);
  assert.equal(byId.get(sprintAction)!.topicLabel, null);
});

test('group discussion sets the active topic as the group, not a card', () => {
  const db = makeTempDb();
  const room = createRoom({ name: 'Sprint 47', theme: 'deploy', facilitator: alice }, db);
  setRoomStage(room.id, alice.email, 3, db);
  const c1 = createCard(room.id, alice, 'build_passing', 'A', db);
  const c2 = createCard(room.id, alice, 'build_passing', 'B', db);
  moveOrClusterCard(room.id, alice.email, { cardId: c2, targetColumnId: 'build_passing', mergeWithCardId: c1 }, db);
  const clusterId = getRoomSnapshot(room.id, alice.email, db)!.clusters[0].id;

  controlTopicTimer(room.id, alice.email, 'select_topic', { clusterId, title: 'Grupo', durationSec: 480 }, db);
  let snap = getRoomSnapshot(room.id, alice.email, db)!;
  assert.equal(snap.room.activeTopicClusterId, clusterId);
  assert.equal(snap.room.activeTopicCardId, null);
  assert.equal(snap.room.topicTimerTitle, 'Grupo');
  assert.equal(snap.room.topicTimerRunning, true);

  // Selecting an ungrouped card clears the group reference.
  const c3 = createCard(room.id, alice, 'build_passing', 'C', db);
  controlTopicTimer(room.id, alice.email, 'select_topic', { cardId: c3, title: 'C', durationSec: 480 }, db);
  snap = getRoomSnapshot(room.id, alice.email, db)!;
  assert.equal(snap.room.activeTopicClusterId, null);
  assert.equal(snap.room.activeTopicCardId, c3);
});

test('room closure is facilitator-only, restricted to stage 6, and idempotent', () => {
  const db = makeTempDb();
  const room = createRoom({ name: 'Sprint 48', theme: 'deploy', facilitator: alice }, db);

  // Rejected before stage 6.
  assert.throws(() => closeRoom(room.id, alice.email, db), /etapa 6/);

  setRoomStage(room.id, alice.email, 6, db);

  // Rejected for non-facilitators.
  assert.throws(() => closeRoom(room.id, bob.email, db), /Apenas o facilitador/);
  assert.equal(isRoomClosed(room.id, db), false, 'failed close attempts must not close the room');

  const first = closeRoom(room.id, alice.email, db);
  assert.equal(first.alreadyClosed, false);
  assert.ok(first.closedAt);
  assert.equal(isRoomClosed(room.id, db), true);

  // Repeated close keeps the original timestamp.
  const second = closeRoom(room.id, alice.email, db);
  assert.equal(second.alreadyClosed, true);
  assert.equal(second.closedAt, first.closedAt);

  // Closed rooms stay in history with the closure timestamp.
  const summary = listRooms(db).find((r) => r.id === room.id);
  assert.ok(summary, 'closed room must remain listed in history');
  assert.equal(summary!.closedAt, first.closedAt);
});

test('every room mutation is rejected after closure while reads still work', () => {
  const db = makeTempDb();
  const room = createRoom({ name: 'Sprint 49', theme: 'deploy', facilitator: alice }, db);
  setRoomStage(room.id, alice.email, 3, db);
  const cardId = createCard(room.id, alice, 'build_passing', 'Card antes do fechamento', db);
  const actionId = createActionItem(
    room.id,
    alice.email,
    { title: 'Ação antes do fechamento', dueDate: '2026-12-20', assignees: [alice.email] },
    db,
  );
  setRoomStage(room.id, alice.email, 6, db);
  const closed = closeRoom(room.id, alice.email, db);

  const before = getRoomSnapshot(room.id, alice.email, db)!;
  const closedMessage = /encerrada/;

  // Representative REST/WebSocket mutation paths all reject.
  assert.throws(() => createCard(room.id, alice, 'build_passing', 'Card depois', db), closedMessage);
  assert.throws(() => createActionItem(room.id, alice.email, { title: 'Ação depois', dueDate: '2026-12-21', assignees: [alice.email] }, db), closedMessage);
  assert.throws(() => toggleVote(room.id, alice.email, 'card', cardId, db), closedMessage);
  assert.throws(() => setRoomStage(room.id, alice.email, 5, db), closedMessage);
  assert.throws(() => controlExecutionTimer(room.id, alice.email, 'start', db), closedMessage);
  assert.throws(() => controlTopicTimer(room.id, alice.email, 'select_topic', { cardId, title: 'X', durationSec: 60 }, db), closedMessage);
  assert.throws(() => submitRotiVote(room.id, alice.email, 4, 'depois', db), closedMessage);
  assert.throws(() => assertRoomOpen(room.id, db), closedMessage);

  // Stored data is untouched and reads still work.
  const after = getRoomSnapshot(room.id, alice.email, db)!;
  assert.equal(after.room.closedAt, closed.closedAt);
  assert.equal(after.cards.length, before.cards.length);
  assert.equal(after.actions.length, before.actions.length);
  assert.equal(after.actions[0].id, actionId);
  assert.equal(after.room.stage, 6, 'stage must not change after closure');
  assert.deepEqual(after.roti, before.roti);
});

test('timer alert levels fire once, reset on reset, and are suppressed when closed', () => {
  const db = makeTempDb();
  const room = createRoom({ name: 'Sprint 50', theme: 'deploy', facilitator: alice }, db);
  setRoomStage(room.id, alice.email, 1, db);

  // Force the timer near the urgency threshold by writing remaining time directly.
  const setTimer = (remainingSec: number, running: number) => {
    db.prepare(
      'UPDATE salas SET timer_remaining_sec = ?, timer_running = ?, timer_updated_at = ? WHERE id = ?',
    ).run(remainingSec, running, Date.now(), room.id);
  };

  setTimer(120, 1);
  let alerts = evaluateTimerAlerts(db).filter((a) => a.roomId === room.id && a.timer === 'room');
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].level, 'warning');
  assert.equal(alerts[0].remainingSec <= 120, true);

  // Same band again: no repeat.
  setTimer(110, 1);
  alerts = evaluateTimerAlerts(db).filter((a) => a.roomId === room.id && a.timer === 'room');
  assert.equal(alerts.length, 0, 'warning must not fire twice for the same countdown');

  // Crossing into urgency fires once.
  setTimer(45, 1);
  alerts = evaluateTimerAlerts(db).filter((a) => a.roomId === room.id && a.timer === 'room');
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].level, 'urgency');

  // Reset makes levels eligible again.
  controlExecutionTimer(room.id, alice.email, 'reset', db);
  setTimer(120, 1);
  alerts = evaluateTimerAlerts(db).filter((a) => a.roomId === room.id && a.timer === 'room');
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].level, 'warning', 'reset must re-arm the alert ladder');

  // Closed rooms never emit alerts.
  setRoomStage(room.id, alice.email, 6, db);
  closeRoom(room.id, alice.email, db);
  setTimer(10, 1);
  alerts = evaluateTimerAlerts(db).filter((a) => a.roomId === room.id);
  assert.equal(alerts.length, 0, 'closed rooms must not emit alerts');
});

test('topic timer alerts reset when a new topic is selected', () => {
  const db = makeTempDb();
  const room = createRoom({ name: 'Sprint 51', theme: 'deploy', facilitator: alice }, db);
  setRoomStage(room.id, alice.email, 5, db);

  controlTopicTimer(room.id, alice.email, 'select_topic', { title: 'Tópico A', durationSec: 60 }, db);
  db.prepare(
    'UPDATE salas SET topic_timer_remaining_sec = ?, topic_timer_running = 1, topic_timer_updated_at = ? WHERE id = ?',
  ).run(45, Date.now(), room.id);

  let alerts = evaluateTimerAlerts(db).filter((a) => a.roomId === room.id && a.timer === 'topic');
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].level, 'warning');

  // Selecting a new topic re-arms the ladder.
  controlTopicTimer(room.id, alice.email, 'select_topic', { title: 'Tópico B', durationSec: 60 }, db);
  db.prepare(
    'UPDATE salas SET topic_timer_remaining_sec = ?, topic_timer_running = 1, topic_timer_updated_at = ? WHERE id = ?',
  ).run(45, Date.now(), room.id);
  alerts = evaluateTimerAlerts(db).filter((a) => a.roomId === room.id && a.timer === 'topic');
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].level, 'warning', 'new topic must re-arm the alert ladder');
});

test('alert configuration is facilitator-only and persisted', () => {
  const db = makeTempDb();
  const room = createRoom({ name: 'Sprint 52', theme: 'deploy', facilitator: alice }, db);

  // Non-facilitator is rejected.
  assert.throws(
    () => updateAlertConfig(room.id, bob.email, { soundEnabled: false }, db),
    /Apenas o facilitador/,
  );

  // Facilitator change persists and appears in the snapshot.
  const updated = updateAlertConfig(
    room.id,
    alice.email,
    { soundEnabled: false, thresholds: { warningSec: 120, urgencySec: 30 } },
    db,
  );
  assert.equal(updated.soundEnabled, false);
  assert.equal(updated.thresholds.warningSec, 120);
  assert.equal(updated.thresholds.urgencySec, 30);

  const snap = getRoomSnapshot(room.id, alice.email, db)!;
  assert.equal(snap.room.alertConfig.soundEnabled, false);
  assert.equal(snap.room.alertConfig.thresholds.warningSec, 120);

  // Closed rooms reject configuration changes.
  setRoomStage(room.id, alice.email, 6, db);
  closeRoom(room.id, alice.email, db);
  assert.throws(
    () => updateAlertConfig(room.id, alice.email, { soundEnabled: true }, db),
    /encerrada/,
  );
});

test('stage budget alert fires once per stage after the budget is exceeded', () => {
  const db = makeTempDb();
  const room = createRoom({ name: 'Sprint budget', theme: 'deploy', facilitator: alice }, db);

  // Stage 1 budget is 5 minutes (STAGES). Move the stage clock back 6 minutes.
  db.prepare('UPDATE salas SET stage_started_at = ? WHERE id = ?').run(
    Date.now() - 6 * 60 * 1000,
    room.id,
  );

  let alerts = evaluateStageBudgetAlerts(db).filter((a) => a.roomId === room.id);
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].stage, 1);
  assert.ok(alerts[0].overBySec >= 60);
  assert.equal(alerts[0].budgetSec, 300);

  // Second pass must not re-emit for the same stage.
  alerts = evaluateStageBudgetAlerts(db).filter((a) => a.roomId === room.id);
  assert.equal(alerts.length, 0);

  // A new stage gets its own budget and can alert again.
  setRoomStage(room.id, alice.email, 2, db);
  db.prepare('UPDATE salas SET stage_started_at = ? WHERE id = ?').run(
    Date.now() - 11 * 60 * 1000,
    room.id,
  );
  alerts = evaluateStageBudgetAlerts(db).filter((a) => a.roomId === room.id);
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].stage, 2);
});

test('stage budget alerts respect the facilitator toggle and closed rooms', () => {
  const db = makeTempDb();
  const room = createRoom({ name: 'Sprint toggle', theme: 'deploy', facilitator: alice }, db);
  db.prepare('UPDATE salas SET stage_started_at = ? WHERE id = ?').run(
    Date.now() - 10 * 60 * 1000,
    room.id,
  );

  updateAlertConfig(room.id, alice.email, { stageBudgetAlertsEnabled: false }, db);
  assert.equal(evaluateStageBudgetAlerts(db).filter((a) => a.roomId === room.id).length, 0);

  updateAlertConfig(room.id, alice.email, { stageBudgetAlertsEnabled: true }, db);
  setRoomStage(room.id, alice.email, 6, db);
  closeRoom(room.id, alice.email, db);
  assert.equal(evaluateStageBudgetAlerts(db).filter((a) => a.roomId === room.id).length, 0);
});

test('recovery actions shorten the topic timer and extend the session timer', () => {
  const db = makeTempDb();
  const room = createRoom({ name: 'Sprint recovery', theme: 'deploy', facilitator: alice }, db);
  setRoomStage(room.id, alice.email, 5, db);

  // Topic timer recovery: shorten to 3 minutes.
  controlTopicTimer(room.id, alice.email, 'select_topic', { title: 'Tópico X', durationSec: 480 }, db);
  controlTopicTimer(room.id, alice.email, 'shorten', { durationSec: 180 }, db);
  let row = db.prepare('SELECT topic_timer_remaining_sec AS r FROM salas WHERE id = ?').get(room.id) as {
    r: number;
  };
  assert.equal(row.r, 180);

  // Shortening never increases a timer that is already shorter.
  controlTopicTimer(room.id, alice.email, 'shorten', { durationSec: 600 }, db);
  row = db.prepare('SELECT topic_timer_remaining_sec AS r FROM salas WHERE id = ?').get(room.id) as {
    r: number;
  };
  assert.equal(row.r, 180);

  // Session recovery: extend by 5 minutes and re-arm alerts.
  db.prepare('UPDATE salas SET timer_remaining_sec = 120, timer_running = 1, timer_alert_level = 3 WHERE id = ?').run(room.id);
  controlExecutionTimer(room.id, alice.email, 'extend', db, 300);
  const session = db
    .prepare('SELECT timer_remaining_sec AS r, timer_alert_level AS l FROM salas WHERE id = ?')
    .get(room.id) as { r: number; l: number };
  assert.equal(session.r, 420);
  assert.equal(session.l, 0);
});

test('reaching zero emits a finished alert and stops the countdown', () => {
  const db = makeTempDb();
  const room = createRoom({ name: 'Sprint zero', theme: 'deploy', facilitator: alice }, db);

  db.prepare(
    'UPDATE salas SET timer_remaining_sec = 2, timer_running = 1, timer_updated_at = ?, timer_alert_level = 0 WHERE id = ?',
  ).run(Date.now() - 5000, room.id);

  const alerts = evaluateTimerAlerts(db).filter((a) => a.roomId === room.id && a.timer === 'room');
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].level, 'finished');

  const row = db
    .prepare('SELECT timer_running, timer_remaining_sec FROM salas WHERE id = ?')
    .get(room.id) as { timer_running: number; timer_remaining_sec: number };
  assert.equal(row.timer_running, 0, 'timer must stop at zero');
  assert.equal(row.timer_remaining_sec, 0);
});
