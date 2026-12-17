import test from 'node:test';
import assert from 'node:assert/strict';
import { appConfig } from '../config.ts';
import { closeAllPools, execute, getPool, queryOne } from '../db/pool.ts';
import { runMigrations } from '../db/migrate.ts';
import {
  addSquadMember,
  canAccessSquad,
  canCreateRoomInSquad,
  createOrganizationWithOwner,
  createSquad,
  findOrCreateUserForLogin,
  listAccessibleSquadIds,
  listSquads,
} from './identityService.ts';
import { issueWebSocketTicket } from '../wsManager.ts';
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
  buildRoomSnapshotBase,
  deriveRoomSnapshotForViewer,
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

const testDatabaseUrls: string[] = [];
let testDbCounter = 0;

function adminConnectionString(): string {
  const url = new URL(appConfig.databaseUrl);
  url.pathname = '/postgres';
  return url.toString();
}

let testTenancy = { organizationId: '', squadId: '', aliceUserId: '', bobUserId: '' };

async function makeTempDb(): Promise<string> {
  testDbCounter += 1;
  const dbName = `retrolabs_test_${process.pid}_${testDbCounter}`;
  const adminPool = getPool(adminConnectionString());
  await adminPool.query(`CREATE DATABASE "${dbName}"`);
  const url = new URL(appConfig.databaseUrl);
  url.pathname = `/${dbName}`;
  const connectionString = url.toString();
  await runMigrations(connectionString);
  const aliceUser = await findOrCreateUserForLogin(
    { email: alice.email, name: alice.name, avatar: alice.avatar, provider: 'google', subject: 'alice-sub' },
    connectionString,
  );
  const bobUser = await findOrCreateUserForLogin(
    { email: bob.email, name: bob.name, avatar: bob.avatar, provider: 'google', subject: 'bob-sub' },
    connectionString,
  );
  const org = await createOrganizationWithOwner(
    { name: 'Empresa Teste', creatorUserId: aliceUser.id },
    connectionString,
  );
  const squad = await createSquad(
    { organizationId: org.id, name: 'Squad Teste', actorUserId: aliceUser.id },
    connectionString,
  );
  testTenancy = {
    organizationId: org.id,
    squadId: squad.id,
    aliceUserId: aliceUser.id,
    bobUserId: bobUser.id,
  };
  testDatabaseUrls.push(connectionString);
  return connectionString;
}

test.after(async () => {
  const adminPool = getPool(adminConnectionString());
  for (const connectionString of testDatabaseUrls) {
    const dbName = new URL(connectionString).pathname.slice(1);
    await adminPool.query(
      'SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1',
      [dbName],
    );
    await adminPool.query(`DROP DATABASE IF EXISTS "${dbName}"`);
  }
  await closeAllPools();
});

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
async function seedCompletedPreviousSprint(db: string): Promise<string> {
  const prev = await createRoom(
    { name: 'Sprint 41 — fixture', theme: 'deploy', facilitator: alice, organizationId: testTenancy.organizationId, squadId: testTenancy.squadId, facilitatorUserId: testTenancy.aliceUserId },
    db,
  );
  const now = new Date().toISOString();
  const insertSql = `
    INSERT INTO plano_acao (
      id, sala_id, linked_card_id, title, acceptance_criteria, due_date,
      assignees_json, completed, created_by, created_at
    ) VALUES ($1, $2, null, $3, $4, $5, $6, 1, $7, $8)
  `;
  await execute(insertSql, ['act-fixture-1', prev.id, 'Acao concluida 1', '', '2026-11-20', JSON.stringify([alice.email]), alice.email, now], db);
  await execute(insertSql, ['act-fixture-2', prev.id, 'Acao concluida 2', '', '2026-11-22', JSON.stringify([alice.email]), alice.email, now], db);
  return prev.id;
}

test('end-to-end room privacy, clustering, anonymous voting limits, and streak multiplier', async () => {
  const db = await makeTempDb();

  // Previous sprint fixture has 2/2 completed actions -> 2.0x streak!
  const previousRoomId = await seedCompletedPreviousSprint(db);
  const room = await createRoom(
    {
      name: 'Sprint 42 — Core',
      theme: 'deploy',
      previousRoomId,
      maxVotesPerUser: 2,
      facilitator: alice,
      organizationId: testTenancy.organizationId,
      squadId: testTenancy.squadId,
      facilitatorUserId: testTenancy.aliceUserId,
    },
    db,
  );
  assert.equal(room.streakMultiplier, 2.0);

  await joinOrUpdateParticipant(room.id, bob, true, db);
  await addKudos(room.id, alice, bob.email, 'Apoio no deploy', 'Ajudou a investigar o alerta.', db);
  await setRoomStage(room.id, alice.email, 2, db);

  const c1 = await createCard(room.id, alice, 'build_passing', 'Deploy canary sem downtime', db);
  const c2 = await createCard(room.id, bob, 'bugs_hotfixes', 'Flaky E2E no pipeline', db);

  // Stage 2 privacy: Bob cannot see Alice's card text
  const bobStage2 = (await getRoomSnapshot(room.id, bob.email, db))!;
  const aliceCardForBob = bobStage2.cards.find((c) => c.id === c1)!;
  const bobCardForBob = bobStage2.cards.find((c) => c.id === c2)!;
  assert.equal(aliceCardForBob.redacted, true);
  assert.equal(aliceCardForBob.content, '');
  assert.equal(bobCardForBob.redacted, undefined);
  assert.equal(bobCardForBob.content, 'Flaky E2E no pipeline');

  // Stage 3 reveal & clustering
  await setRoomStage(room.id, alice.email, 3, db);
  const c3 = await createCard(room.id, alice, 'bugs_hotfixes', 'Timeout no runner CI', db);
  await moveOrClusterCard(
    room.id,
    alice.email,
    { cardId: c3, targetColumnId: 'bugs_hotfixes', mergeWithCardId: c2 },
    db,
  );
  const stage3Snap = (await getRoomSnapshot(room.id, bob.email, db))!;
  assert.equal(stage3Snap.clusters.length, 1);
  assert.equal(stage3Snap.cards.find((c) => c.id === c1)!.redacted, undefined);

  // Stage 4 anonymous voting limits (grouped cards vote as one target)
  await setRoomStage(room.id, alice.email, 4, db);
  const clusterId = (await getRoomSnapshot(room.id, alice.email, db))!.clusters[0].id;
  await toggleVote(room.id, bob.email, 'cluster', clusterId, db);
  await toggleVote(room.id, bob.email, 'card', c1, db);
  // c2 is inside the group, so it is not individually votable.
  await assert.rejects(async () => await toggleVote(room.id, bob.email, 'card', c2, db),
    /Vote no grupo ao qual o card pertence/,
  );
  // A third distinct target exceeds the 2-vote limit.
  const c4 = await createCard(room.id, alice, 'build_passing', 'Card extra fora do grupo', db);
  await assert.rejects(async () => await toggleVote(room.id, bob.email, 'card', c4, db),
    /Limite de 2 votos/,
  );

  const afterVote = (await getRoomSnapshot(room.id, alice.email, db))!;
  const clusterTarget = afterVote.voteTargets.find((t) => t.id === clusterId)!;
  assert.equal(clusterTarget.type, 'cluster');
  assert.equal(clusterTarget.voteCount, 1);
  assert.deepEqual(new Set(clusterTarget.cardIds), new Set([c2, c3]));
  const cardTarget = afterVote.voteTargets.find((t) => t.id === c1)!;
  assert.equal(cardTarget.type, 'card');
  assert.equal(cardTarget.voteCount, 1);

  // Stage 5 multi-assignee action + Stage 6 ROTI & Boss defeat
  await setRoomStage(room.id, alice.email, 5, db);
  await createActionItem(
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

  await setRoomStage(room.id, alice.email, 6, db);
  await submitRotiVote(room.id, bob.email, 5, 'Ótima retro', db);

  const finalSnap = (await getRoomSnapshot(room.id, alice.email, db))!;
  assert.equal(finalSnap.room.bossDefeated, true);
  assert.equal(finalSnap.room.bossHp, 0);
  assert.equal(finalSnap.actions[0].assignees.length, 2);

  assert.equal(await deleteRoom(room.id, bob.email, db), 'forbidden');
  assert.equal(await deleteRoom(room.id, alice.email, db), 'deleted');
  assert.equal(await deleteRoom(room.id, alice.email, db), 'not_found');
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
    const row = (await queryOne<{ count: number }>(`SELECT COUNT(*) AS count FROM ${table} WHERE sala_id = $1`, [room.id], db))!;
    assert.equal(row.count, 0, `${table} should be cascaded when room is deleted`);
  }
});

test('room creation rejects blank names', async () => {
  const db = await makeTempDb();
  await assert.rejects(async () => await createRoom({ name: '   ', theme: 'deploy', facilitator: alice, organizationId: testTenancy.organizationId, squadId: testTenancy.squadId, facilitatorUserId: testTenancy.aliceUserId }, db),
    /Dê um nome para a retrospectiva/,
  );
  const count = (await queryOne<{ c: number }>('SELECT COUNT(*) AS c FROM salas', [], db))!.c;
  assert.equal(count, 0, 'no room should exist after a rejected creation on an empty database');
});

test('room timer starts once on facilitator first Check-in entry and never restarts', async () => {
  const db = await makeTempDb();
  const room = await createRoom({ name: 'Sprint 43', theme: 'deploy', facilitator: alice, organizationId: testTenancy.organizationId, squadId: testTenancy.squadId, facilitatorUserId: testTenancy.aliceUserId }, db);
  await joinOrUpdateParticipant(room.id, bob, true, db);

  // Participant entry does not start the timer.
  assert.equal(await ensureRoomTimerStartedOnFirstEntry(room.id, bob.email, db), false);
  let row = (await queryOne<{ timer_started_at: number | null; timer_running: number }>('SELECT timer_started_at, timer_running FROM salas WHERE id = $1', [room.id], db))!;
  assert.equal(row.timer_started_at, null);
  assert.equal(row.timer_running, 0);

  // Facilitator first entry starts it.
  assert.equal(await ensureRoomTimerStartedOnFirstEntry(room.id, alice.email, db), true);
  row = (await queryOne<{ timer_started_at: number | null; timer_running: number }>('SELECT timer_started_at, timer_running FROM salas WHERE id = $1', [room.id], db))!;
  assert.ok(row.timer_started_at !== null);
  assert.equal(row.timer_running, 1);

  // Pause then revisit must not restart.
  await execute('UPDATE salas SET timer_running = 0 WHERE id = $1', [room.id], db);
  assert.equal(await ensureRoomTimerStartedOnFirstEntry(room.id, alice.email, db), false);
  const after = (await queryOne<{ timer_running: number }>('SELECT timer_running FROM salas WHERE id = $1', [room.id], db))!;
  assert.equal(after.timer_running, 0, 'paused timer must stay paused on revisit');
});

test('Power-Up activations are no longer processed by the server', async () => {
  const db = await makeTempDb();
  const room = await createRoom({ name: 'Sprint 44', theme: 'deploy', facilitator: alice, organizationId: testTenancy.organizationId, squadId: testTenancy.squadId, facilitatorUserId: testTenancy.aliceUserId }, db);
  const before = (await getRoomSnapshot(room.id, alice.email, db))!;
  // Historical records are still exposed read-only.
  assert.ok(Array.isArray(before.powerUps));
  const powerUpCount = (await queryOne<{ c: number }>('SELECT COUNT(*) AS c FROM power_ups WHERE sala_id = $1', [room.id], db))!.c;
  assert.equal(powerUpCount, 0);
});

/**
 * REMOVIDO na Fase 1 (plataforma-squads-fundacao): o teste exercitava a
 * migracao unica do SQLite legado (votos card-only) dentro de initDatabase.
 * O schema Postgres ja nasce no formato final (votos por alvo), entao nao ha
 * migracao legada a exercitar; o comportamento equivalente esta coberto
 * pelos testes de votacao por grupo/card abaixo.
 */

test('group membership changes invalidate only affected target votes', async () => {
  const db = await makeTempDb();
  const room = await createRoom({ name: 'Sprint 45', theme: 'deploy', maxVotesPerUser: 5, facilitator: alice, organizationId: testTenancy.organizationId, squadId: testTenancy.squadId, facilitatorUserId: testTenancy.aliceUserId }, db);
  await setRoomStage(room.id, alice.email, 3, db);
  const c1 = await createCard(room.id, alice, 'build_passing', 'Card um', db);
  const c2 = await createCard(room.id, alice, 'build_passing', 'Card dois', db);
  const c3 = await createCard(room.id, alice, 'build_passing', 'Card tres', db);

  // Group c2 + c3.
  await moveOrClusterCard(room.id, alice.email, { cardId: c3, targetColumnId: 'build_passing', mergeWithCardId: c2 }, db);
  const clusterId = (await getRoomSnapshot(room.id, alice.email, db))!.clusters[0].id;

  await setRoomStage(room.id, alice.email, 4, db);
  await toggleVote(room.id, alice.email, 'card', c1, db);
  await toggleVote(room.id, alice.email, 'cluster', clusterId, db);

  let snap = (await getRoomSnapshot(room.id, alice.email, db))!;
  assert.equal(snap.voteTargets.find((t) => t.id === c1)!.voteCount, 1);
  assert.equal(snap.voteTargets.find((t) => t.id === clusterId)!.voteCount, 1);

  // Add c1 into the group: only the affected card + cluster votes clear.
  await moveOrClusterCard(room.id, alice.email, { cardId: c1, targetColumnId: 'build_passing', targetClusterId: clusterId }, db);

  snap = (await getRoomSnapshot(room.id, alice.email, db))!;
  assert.equal(snap.voteTargets.find((t) => t.id === clusterId)!.voteCount, 0);
  assert.equal(snap.voteTargets.find((t) => t.id === c1), undefined, 'c1 is now part of the group');
  assert.equal(snap.remainingVotes, 5, 'all affected votes were released');
});

test('action links support group, card, and sprint-wide topics with label snapshots', async () => {
  const db = await makeTempDb();
  const room = await createRoom({ name: 'Sprint 46', theme: 'deploy', facilitator: alice, organizationId: testTenancy.organizationId, squadId: testTenancy.squadId, facilitatorUserId: testTenancy.aliceUserId }, db);
  await setRoomStage(room.id, alice.email, 3, db);

  const c1 = await createCard(room.id, alice, 'build_passing', 'Card solto', db);
  const c2 = await createCard(room.id, alice, 'bugs_hotfixes', 'Bug agrupado A', db);
  const c3 = await createCard(room.id, alice, 'bugs_hotfixes', 'Bug agrupado B', db);
  await moveOrClusterCard(room.id, alice.email, { cardId: c3, targetColumnId: 'bugs_hotfixes', mergeWithCardId: c2 }, db);
  const clusterId = (await getRoomSnapshot(room.id, alice.email, db))!.clusters[0].id;
  await renameCluster(room.id, clusterId, 'Grupo de Bugs', db);

  // Group-linked action snapshots the group title.
  const groupAction = await createActionItem(
    room.id,
    alice.email,
    { title: 'Ação do grupo', dueDate: '2026-12-10', assignees: [alice.email], linkedClusterId: clusterId },
    db,
  );
  // Card-linked action snapshots the card content.
  const cardAction = await createActionItem(
    room.id,
    alice.email,
    { title: 'Ação do card', dueDate: '2026-12-11', assignees: [alice.email], linkedCardId: c1 },
    db,
  );
  // Sprint-wide action has no topic.
  const sprintAction = await createActionItem(
    room.id,
    alice.email,
    { title: 'Ação da sprint', dueDate: '2026-12-12', assignees: [alice.email] },
    db,
  );

  // Renaming the group later must not rewrite the historical label snapshot.
  await renameCluster(room.id, clusterId, 'Grupo Renomeado', db);

  const snap = (await getRoomSnapshot(room.id, alice.email, db))!;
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

test('group discussion sets the active topic as the group, not a card', async () => {
  const db = await makeTempDb();
  const room = await createRoom({ name: 'Sprint 47', theme: 'deploy', facilitator: alice, organizationId: testTenancy.organizationId, squadId: testTenancy.squadId, facilitatorUserId: testTenancy.aliceUserId }, db);
  await setRoomStage(room.id, alice.email, 3, db);
  const c1 = await createCard(room.id, alice, 'build_passing', 'A', db);
  const c2 = await createCard(room.id, alice, 'build_passing', 'B', db);
  await moveOrClusterCard(room.id, alice.email, { cardId: c2, targetColumnId: 'build_passing', mergeWithCardId: c1 }, db);
  const clusterId = (await getRoomSnapshot(room.id, alice.email, db))!.clusters[0].id;

  await controlTopicTimer(room.id, alice.email, 'select_topic', { clusterId, title: 'Grupo', durationSec: 480 }, db);
  let snap = (await getRoomSnapshot(room.id, alice.email, db))!;
  assert.equal(snap.room.activeTopicClusterId, clusterId);
  assert.equal(snap.room.activeTopicCardId, null);
  assert.equal(snap.room.topicTimerTitle, 'Grupo');
  assert.equal(snap.room.topicTimerRunning, true);

  // Selecting an ungrouped card clears the group reference.
  const c3 = await createCard(room.id, alice, 'build_passing', 'C', db);
  await controlTopicTimer(room.id, alice.email, 'select_topic', { cardId: c3, title: 'C', durationSec: 480 }, db);
  snap = (await getRoomSnapshot(room.id, alice.email, db))!;
  assert.equal(snap.room.activeTopicClusterId, null);
  assert.equal(snap.room.activeTopicCardId, c3);
});

test('room closure is facilitator-only, restricted to stage 6, and idempotent', async () => {
  const db = await makeTempDb();
  const room = await createRoom({ name: 'Sprint 48', theme: 'deploy', facilitator: alice, organizationId: testTenancy.organizationId, squadId: testTenancy.squadId, facilitatorUserId: testTenancy.aliceUserId }, db);

  // Rejected before stage 6.
  await assert.rejects(async () => await closeRoom(room.id, alice.email, db), /etapa 6/);

  await setRoomStage(room.id, alice.email, 6, db);

  // Rejected for non-facilitators.
  await assert.rejects(async () => await closeRoom(room.id, bob.email, db), /Apenas o facilitador/);
  assert.equal(await isRoomClosed(room.id, db), false, 'failed close attempts must not close the room');

  const first = await closeRoom(room.id, alice.email, db);
  assert.equal(first.alreadyClosed, false);
  assert.ok(first.closedAt);
  assert.equal(await isRoomClosed(room.id, db), true);

  // Repeated close keeps the original timestamp.
  const second = await closeRoom(room.id, alice.email, db);
  assert.equal(second.alreadyClosed, true);
  assert.equal(second.closedAt, first.closedAt);

  // Closed rooms stay in history with the closure timestamp.
  const summary = (await listRooms(db)).find((r) => r.id === room.id);
  assert.ok(summary, 'closed room must remain listed in history');
  assert.equal(summary!.closedAt, first.closedAt);
});

test('every room mutation is rejected after closure while reads still work', async () => {
  const db = await makeTempDb();
  const room = await createRoom({ name: 'Sprint 49', theme: 'deploy', facilitator: alice, organizationId: testTenancy.organizationId, squadId: testTenancy.squadId, facilitatorUserId: testTenancy.aliceUserId }, db);
  await setRoomStage(room.id, alice.email, 3, db);
  const cardId = await createCard(room.id, alice, 'build_passing', 'Card antes do fechamento', db);
  const actionId = await createActionItem(
    room.id,
    alice.email,
    { title: 'Ação antes do fechamento', dueDate: '2026-12-20', assignees: [alice.email] },
    db,
  );
  await setRoomStage(room.id, alice.email, 6, db);
  const closed = await closeRoom(room.id, alice.email, db);

  const before = (await getRoomSnapshot(room.id, alice.email, db))!;
  const closedMessage = /encerrada/;

  // Representative REST/WebSocket mutation paths all reject.
  await assert.rejects(async () => await createCard(room.id, alice, 'build_passing', 'Card depois', db), closedMessage);
  await assert.rejects(async () => await createActionItem(room.id, alice.email, { title: 'Ação depois', dueDate: '2026-12-21', assignees: [alice.email] }, db), closedMessage);
  await assert.rejects(async () => await toggleVote(room.id, alice.email, 'card', cardId, db), closedMessage);
  await assert.rejects(async () => await setRoomStage(room.id, alice.email, 5, db), closedMessage);
  await assert.rejects(async () => await controlExecutionTimer(room.id, alice.email, 'start', db), closedMessage);
  await assert.rejects(async () => await controlTopicTimer(room.id, alice.email, 'select_topic', { cardId, title: 'X', durationSec: 60 }, db), closedMessage);
  await assert.rejects(async () => await submitRotiVote(room.id, alice.email, 4, 'depois', db), closedMessage);
  await assert.rejects(async () => await assertRoomOpen(room.id, db), closedMessage);

  // Stored data is untouched and reads still work.
  const after = (await getRoomSnapshot(room.id, alice.email, db))!;
  assert.equal(after.room.closedAt, closed.closedAt);
  assert.equal(after.cards.length, before.cards.length);
  assert.equal(after.actions.length, before.actions.length);
  assert.equal(after.actions[0].id, actionId);
  assert.equal(after.room.stage, 6, 'stage must not change after closure');
  assert.deepEqual(after.roti, before.roti);
});

test('timer alert levels fire once, reset on reset, and are suppressed when closed', async () => {
  const db = await makeTempDb();
  const room = await createRoom({ name: 'Sprint 50', theme: 'deploy', facilitator: alice, organizationId: testTenancy.organizationId, squadId: testTenancy.squadId, facilitatorUserId: testTenancy.aliceUserId }, db);
  await setRoomStage(room.id, alice.email, 1, db);

  // Force the timer near the urgency threshold by writing remaining time directly.
  const setTimer = async (remainingSec: number, running: number) => {
    await execute(
      'UPDATE salas SET timer_remaining_sec = $1, timer_running = $2, timer_updated_at = $3 WHERE id = $4',
      [remainingSec, running, Date.now(), room.id], db,
    );
  };

  await setTimer(120, 1);
  let alerts = (await evaluateTimerAlerts(db)).filter((a) => a.roomId === room.id && a.timer === 'room');
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].level, 'warning');
  assert.equal(alerts[0].remainingSec <= 120, true);

  // Same band again: no repeat.
  await setTimer(110, 1);
  alerts = (await evaluateTimerAlerts(db)).filter((a) => a.roomId === room.id && a.timer === 'room');
  assert.equal(alerts.length, 0, 'warning must not fire twice for the same countdown');

  // Crossing into urgency fires once.
  await setTimer(45, 1);
  alerts = (await evaluateTimerAlerts(db)).filter((a) => a.roomId === room.id && a.timer === 'room');
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].level, 'urgency');

  // Reset makes levels eligible again.
  await controlExecutionTimer(room.id, alice.email, 'reset', db);
  await setTimer(120, 1);
  alerts = (await evaluateTimerAlerts(db)).filter((a) => a.roomId === room.id && a.timer === 'room');
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].level, 'warning', 'reset must re-arm the alert ladder');

  // Closed rooms never emit alerts.
  await setRoomStage(room.id, alice.email, 6, db);
  await closeRoom(room.id, alice.email, db);
  await setTimer(10, 1);
  alerts = (await evaluateTimerAlerts(db)).filter((a) => a.roomId === room.id);
  assert.equal(alerts.length, 0, 'closed rooms must not emit alerts');
});

test('topic timer alerts reset when a new topic is selected', async () => {
  const db = await makeTempDb();
  const room = await createRoom({ name: 'Sprint 51', theme: 'deploy', facilitator: alice, organizationId: testTenancy.organizationId, squadId: testTenancy.squadId, facilitatorUserId: testTenancy.aliceUserId }, db);
  await setRoomStage(room.id, alice.email, 5, db);

  await controlTopicTimer(room.id, alice.email, 'select_topic', { title: 'Tópico A', durationSec: 60 }, db);
  await execute('UPDATE salas SET topic_timer_remaining_sec = $1, topic_timer_running = 1, topic_timer_updated_at = $2 WHERE id = $3', [45, Date.now(), room.id], db);

  let alerts = (await evaluateTimerAlerts(db)).filter((a) => a.roomId === room.id && a.timer === 'topic');
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].level, 'warning');

  // Selecting a new topic re-arms the ladder.
  await controlTopicTimer(room.id, alice.email, 'select_topic', { title: 'Tópico B', durationSec: 60 }, db);
  await execute('UPDATE salas SET topic_timer_remaining_sec = $1, topic_timer_running = 1, topic_timer_updated_at = $2 WHERE id = $3', [45, Date.now(), room.id], db);
  alerts = (await evaluateTimerAlerts(db)).filter((a) => a.roomId === room.id && a.timer === 'topic');
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].level, 'warning', 'new topic must re-arm the alert ladder');
});

test('alert configuration is facilitator-only and persisted', async () => {
  const db = await makeTempDb();
  const room = await createRoom({ name: 'Sprint 52', theme: 'deploy', facilitator: alice, organizationId: testTenancy.organizationId, squadId: testTenancy.squadId, facilitatorUserId: testTenancy.aliceUserId }, db);

  // Non-facilitator is rejected.
  await assert.rejects(async () => await updateAlertConfig(room.id, bob.email, { soundEnabled: false }, db),
    /Apenas o facilitador/,
  );

  // Facilitator change persists and appears in the snapshot.
  const updated = await updateAlertConfig(
    room.id,
    alice.email,
    { soundEnabled: false, thresholds: { warningSec: 120, urgencySec: 30 } },
    db,
  );
  assert.equal(updated.soundEnabled, false);
  assert.equal(updated.thresholds.warningSec, 120);
  assert.equal(updated.thresholds.urgencySec, 30);

  const snap = (await getRoomSnapshot(room.id, alice.email, db))!;
  assert.equal(snap.room.alertConfig.soundEnabled, false);
  assert.equal(snap.room.alertConfig.thresholds.warningSec, 120);

  // Closed rooms reject configuration changes.
  await setRoomStage(room.id, alice.email, 6, db);
  await closeRoom(room.id, alice.email, db);
  await assert.rejects(async () => await updateAlertConfig(room.id, alice.email, { soundEnabled: true }, db),
    /encerrada/,
  );
});

test('stage budget alert fires once per stage after the budget is exceeded', async () => {
  const db = await makeTempDb();
  const room = await createRoom({ name: 'Sprint budget', theme: 'deploy', facilitator: alice, organizationId: testTenancy.organizationId, squadId: testTenancy.squadId, facilitatorUserId: testTenancy.aliceUserId }, db);

  // Stage 1 budget is 5 minutes (STAGES). Move the stage clock back 6 minutes.
  await execute('UPDATE salas SET stage_started_at = $1 WHERE id = $2', [Date.now() - 6 * 60 * 1000, room.id], db);

  let alerts = (await evaluateStageBudgetAlerts(db)).filter((a) => a.roomId === room.id);
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].stage, 1);
  assert.ok(alerts[0].overBySec >= 60);
  assert.equal(alerts[0].budgetSec, 300);

  // Second pass must not re-emit for the same stage.
  alerts = (await evaluateStageBudgetAlerts(db)).filter((a) => a.roomId === room.id);
  assert.equal(alerts.length, 0);

  // A new stage gets its own budget and can alert again.
  await setRoomStage(room.id, alice.email, 2, db);
  await execute('UPDATE salas SET stage_started_at = $1 WHERE id = $2', [Date.now() - 11 * 60 * 1000, room.id], db);
  alerts = (await evaluateStageBudgetAlerts(db)).filter((a) => a.roomId === room.id);
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].stage, 2);
});

test('stage budget alerts respect the facilitator toggle and closed rooms', async () => {
  const db = await makeTempDb();
  const room = await createRoom({ name: 'Sprint toggle', theme: 'deploy', facilitator: alice, organizationId: testTenancy.organizationId, squadId: testTenancy.squadId, facilitatorUserId: testTenancy.aliceUserId }, db);
  await execute('UPDATE salas SET stage_started_at = $1 WHERE id = $2', [Date.now() - 10 * 60 * 1000, room.id], db);

  await updateAlertConfig(room.id, alice.email, { stageBudgetAlertsEnabled: false }, db);
  assert.equal((await evaluateStageBudgetAlerts(db)).filter((a) => a.roomId === room.id).length, 0);

  await updateAlertConfig(room.id, alice.email, { stageBudgetAlertsEnabled: true }, db);
  await setRoomStage(room.id, alice.email, 6, db);
  await closeRoom(room.id, alice.email, db);
  assert.equal((await evaluateStageBudgetAlerts(db)).filter((a) => a.roomId === room.id).length, 0);
});

test('recovery actions shorten the topic timer and extend the session timer', async () => {
  const db = await makeTempDb();
  const room = await createRoom({ name: 'Sprint recovery', theme: 'deploy', facilitator: alice, organizationId: testTenancy.organizationId, squadId: testTenancy.squadId, facilitatorUserId: testTenancy.aliceUserId }, db);
  await setRoomStage(room.id, alice.email, 5, db);

  // Topic timer recovery: shorten to 3 minutes.
  await controlTopicTimer(room.id, alice.email, 'select_topic', { title: 'Tópico X', durationSec: 480 }, db);
  await controlTopicTimer(room.id, alice.email, 'shorten', { durationSec: 180 }, db);
  let row = (await queryOne<{ r: number }>('SELECT topic_timer_remaining_sec AS r FROM salas WHERE id = $1', [room.id], db))!;
  assert.equal(row.r, 180);

  // Shortening never increases a timer that is already shorter.
  await controlTopicTimer(room.id, alice.email, 'shorten', { durationSec: 600 }, db);
  row = (await queryOne<{ r: number }>('SELECT topic_timer_remaining_sec AS r FROM salas WHERE id = $1', [room.id], db))!;
  assert.equal(row.r, 180);

  // Session recovery: extend by 5 minutes and re-arm alerts.
  await execute('UPDATE salas SET timer_remaining_sec = 120, timer_running = 1, timer_alert_level = 3 WHERE id = $1', [room.id], db);
  await controlExecutionTimer(room.id, alice.email, 'extend', db, 300);
  const session = (await queryOne<{ r: number; l: number }>('SELECT timer_remaining_sec AS r, timer_alert_level AS l FROM salas WHERE id = $1', [room.id], db))!;
  assert.equal(session.r, 420);
  assert.equal(session.l, 0);
});

test('reaching zero emits a finished alert and stops the countdown', async () => {
  const db = await makeTempDb();
  const room = await createRoom({ name: 'Sprint zero', theme: 'deploy', facilitator: alice, organizationId: testTenancy.organizationId, squadId: testTenancy.squadId, facilitatorUserId: testTenancy.aliceUserId }, db);

  await execute('UPDATE salas SET timer_remaining_sec = 2, timer_running = 1, timer_updated_at = $1, timer_alert_level = 0 WHERE id = $2', [Date.now() - 5000, room.id], db);

  const alerts = (await evaluateTimerAlerts(db)).filter((a) => a.roomId === room.id && a.timer === 'room');
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].level, 'finished');

  const row = (await queryOne<{ timer_running: number; timer_remaining_sec: number }>('SELECT timer_running, timer_remaining_sec FROM salas WHERE id = $1', [room.id], db))!;
  assert.equal(row.timer_running, 0, 'timer must stop at zero');
  assert.equal(row.timer_remaining_sec, 0);
});

test('previous room from another squad is ignored and listRooms is org/squad scoped', async () => {
  const db = await makeTempDb();
  const otherSquad = await createSquad(
    { organizationId: testTenancy.organizationId, name: 'Outra Squad', actorUserId: testTenancy.aliceUserId },
    db,
  );
  const roomB = await createRoom(
    {
      name: 'Sprint B',
      theme: 'deploy',
      facilitator: alice,
      organizationId: testTenancy.organizationId,
      squadId: otherSquad.id,
      facilitatorUserId: testTenancy.aliceUserId,
    },
    db,
  );
  const roomA = await createRoom(
    {
      name: 'Sprint A',
      theme: 'deploy',
      previousRoomId: roomB.id,
      facilitator: alice,
      organizationId: testTenancy.organizationId,
      squadId: testTenancy.squadId,
      facilitatorUserId: testTenancy.aliceUserId,
    },
    db,
  );
  assert.equal(roomA.previousRoomId, null, 'previous room de outra squad não pode ser vinculada');
  assert.equal(roomA.streakMultiplier, 1, 'streak deve ser neutro sem vínculo válido');

  const roomB2 = await createRoom(
    {
      name: 'Sprint B2',
      theme: 'deploy',
      previousRoomId: roomB.id,
      facilitator: alice,
      organizationId: testTenancy.organizationId,
      squadId: otherSquad.id,
      facilitatorUserId: testTenancy.aliceUserId,
    },
    db,
  );
  assert.equal(roomB2.previousRoomId, roomB.id, 'previous room da mesma squad vincula');

  const scoped = await listRooms(db, { organizationId: testTenancy.organizationId, squadId: otherSquad.id });
  assert.deepEqual(scoped.map((r) => r.id).sort(), [roomB.id, roomB2.id].sort());
  assert.equal(
    (await listRooms(db, { organizationId: 'org-inexistente' })).length,
    0,
    'outra organização não lista nada',
  );

  const summary = scoped.find((r) => r.id === roomB.id);
  assert.equal(summary?.facilitatorName, 'Alice', 'facilitador identificado pelo usuário vinculado');
  assert.equal(summary?.facilitatorUserId, testTenancy.aliceUserId);
});

test('ws ticket issuance denies rooms from another organization', async () => {
  const db = await makeTempDb();
  const room = await createRoom(
    {
      name: 'Sprint WS',
      theme: 'deploy',
      facilitator: alice,
      organizationId: testTenancy.organizationId,
      squadId: testTenancy.squadId,
      facilitatorUserId: testTenancy.aliceUserId,
    },
    db,
  );
  assert.equal(
    await issueWebSocketTicket(room.id, alice, 'org-outra', testTenancy.aliceUserId, db),
    null,
    'ticket de outra organização deve ser negado',
  );
  const ticket = await issueWebSocketTicket(room.id, alice, testTenancy.organizationId, testTenancy.aliceUserId, db);
  assert.ok(ticket, 'ticket da organização correta é emitido');
});

// --- Acesso a retrospectivas escopado por vínculo com a squad -------------

async function makeSquadAccessFixture(db: string) {
  const makeOrgMember = async (email: string, name: string, subject: string) => {
    const user = await findOrCreateUserForLogin(
      { email, name, avatar: 'bug', provider: 'google', subject },
      db,
    );
    await execute(
      "INSERT INTO organization_memberships (id, organization_id, user_id, role) VALUES ($1, $2, $3, 'member')",
      [`memb-test-${user.id}`, testTenancy.organizationId, user.id],
      db,
    );
    return user;
  };
  // Carol: membro da organização, sem vínculo com nenhuma squad.
  const carolUser = await makeOrgMember('carol@suaempresa.com.br', 'Carol', 'carol-sub');
  // Dave: membro da organização e membro (não-líder) da squad principal.
  const daveUser = await makeOrgMember('dave@suaempresa.com.br', 'Dave', 'dave-sub');
  await addSquadMember(
    {
      organizationId: testTenancy.organizationId,
      squadId: testTenancy.squadId,
      actorUserId: testTenancy.aliceUserId,
      targetUserId: daveUser.id,
      squadRole: 'member',
    },
    db,
  );
  const otherSquad = await createSquad(
    { organizationId: testTenancy.organizationId, name: 'Squad Vizinha', actorUserId: testTenancy.aliceUserId },
    db,
  );
  const profile = (email: string, name: string): UserProfile => ({
    email,
    name,
    avatar: 'bug',
    domain: 'suaempresa.com.br',
  });
  return {
    carolUser,
    carolProfile: profile('carol@suaempresa.com.br', 'Carol'),
    daveUser,
    daveProfile: profile('dave@suaempresa.com.br', 'Dave'),
    otherSquad,
  };
}

test('squad access helpers: owner acessa todas, membro só a própria squad', async () => {
  const db = await makeTempDb();
  const { carolUser, daveUser, otherSquad } = await makeSquadAccessFixture(db);

  // Alice é owner da organização: acesso irrestrito (null = todas).
  assert.equal(await listAccessibleSquadIds(testTenancy.aliceUserId, testTenancy.organizationId, db), null);
  assert.equal(await canAccessSquad(testTenancy.aliceUserId, testTenancy.organizationId, otherSquad.id, db), true);

  // Carol é membro da organização, mas de nenhuma squad: nada acessível.
  assert.deepEqual(await listAccessibleSquadIds(carolUser.id, testTenancy.organizationId, db), []);
  assert.equal(await canAccessSquad(carolUser.id, testTenancy.organizationId, testTenancy.squadId, db), false);

  // Dave é member da squad principal: acessa só ela.
  assert.deepEqual(await listAccessibleSquadIds(daveUser.id, testTenancy.organizationId, db), [testTenancy.squadId]);
  assert.equal(await canAccessSquad(daveUser.id, testTenancy.organizationId, testTenancy.squadId, db), true);
  assert.equal(await canAccessSquad(daveUser.id, testTenancy.organizationId, otherSquad.id, db), false);

  // listRooms escopado pelas squads vinculadas não vaza salas alheias.
  const room = await createRoom(
    {
      name: 'Sprint acesso',
      theme: 'deploy',
      facilitator: alice,
      organizationId: testTenancy.organizationId,
      squadId: testTenancy.squadId,
      facilitatorUserId: testTenancy.aliceUserId,
    },
    db,
  );
  assert.equal((await listRooms(db, { organizationId: testTenancy.organizationId, squadIds: [] })).length, 0);
  assert.deepEqual(
    (await listRooms(db, { organizationId: testTenancy.organizationId, squadIds: [testTenancy.squadId] })).map((r) => r.id),
    [room.id],
  );
  assert.equal(
    (await listRooms(db, { organizationId: testTenancy.organizationId, squadIds: [otherSquad.id] })).length,
    0,
  );
});

test('ws ticket é negado para membro sem vínculo com a squad da sala', async () => {
  const db = await makeTempDb();
  const { carolUser, carolProfile, daveUser, daveProfile } = await makeSquadAccessFixture(db);
  const room = await createRoom(
    {
      name: 'Sprint ticket squad',
      theme: 'deploy',
      facilitator: alice,
      organizationId: testTenancy.organizationId,
      squadId: testTenancy.squadId,
      facilitatorUserId: testTenancy.aliceUserId,
    },
    db,
  );

  assert.equal(
    await issueWebSocketTicket(room.id, carolProfile, testTenancy.organizationId, carolUser.id, db),
    null,
    'membro da organização sem squad não recebe ticket',
  );
  assert.ok(
    await issueWebSocketTicket(room.id, daveProfile, testTenancy.organizationId, daveUser.id, db),
    'membro da squad recebe ticket',
  );
  assert.ok(
    await issueWebSocketTicket(room.id, alice, testTenancy.organizationId, testTenancy.aliceUserId, db),
    'owner recebe ticket em qualquer squad',
  );
});


test('criação de sala: só lead com pessoa vinculada; owner é isento', async () => {
  const db = await makeTempDb();
  const { carolUser, daveUser, otherSquad } = await makeSquadAccessFixture(db);
  const orgId = testTenancy.organizationId;
  const squadId = testTenancy.squadId;

  // Owner da organização: cria em qualquer squad, mesmo sem ficha de pessoa.
  assert.equal(await canCreateRoomInSquad(testTenancy.aliceUserId, orgId, otherSquad.id, db), true);

  // Member da squad (Dave) e membro sem squad (Carol): não criam.
  assert.equal(await canCreateRoomInSquad(daveUser.id, orgId, squadId, db), false);
  assert.equal(await canCreateRoomInSquad(carolUser.id, orgId, squadId, db), false);

  // Dave promovido a lead, ainda sem pessoa vinculada: não cria.
  await execute(
    "UPDATE squad_members SET squad_role = 'lead' WHERE organization_id = $1 AND squad_id = $2 AND user_id = $3",
    [orgId, squadId, daveUser.id],
    db,
  );
  assert.equal(await canCreateRoomInSquad(daveUser.id, orgId, squadId, db), false);

  // Com ficha de pessoa ativa vinculada ao login: cria; listSquads reflete.
  await execute(
    `INSERT INTO persons (id, organization_id, squad_id, user_id, name, email, job_title, status)
     VALUES ($1, $2, $3, $4, 'Dave', 'dave@suaempresa.com.br', 'Dev', 'active')`,
    [`person-test-${daveUser.id}`, orgId, squadId, daveUser.id],
    db,
  );
  assert.equal(await canCreateRoomInSquad(daveUser.id, orgId, squadId, db), true);
  const squadsForDave = await listSquads(orgId, daveUser.id, {}, db);
  assert.equal(squadsForDave.find((s) => s.id === squadId)?.can_create_room, true);
  assert.equal(squadsForDave.find((s) => s.id === otherSquad.id)?.can_create_room, false);

  // Pessoa não ativa (on_leave) deixa de liberar a criação.
  await execute('UPDATE persons SET status = $1 WHERE user_id = $2', ['on_leave', daveUser.id], db);
  assert.equal(await canCreateRoomInSquad(daveUser.id, orgId, squadId, db), false);
});

test('fase5: derivação por espectador preserva redação, votos individuais e ordenação', async () => {
  const db = await makeTempDb();
  const room = await createRoom(
    {
      name: 'Sprint derivação',
      theme: 'deploy',
      maxVotesPerUser: 3,
      facilitator: alice,
      organizationId: testTenancy.organizationId,
      squadId: testTenancy.squadId,
      facilitatorUserId: testTenancy.aliceUserId,
    },
    db,
  );
  await joinOrUpdateParticipant(room.id, bob, true, db);
  await setRoomStage(room.id, alice.email, 2, db);
  const cardAlice = await createCard(room.id, alice, 'build_passing', 'Card da Alice', db);
  const cardBob = await createCard(room.id, bob, 'bugs_hotfixes', 'Card do Bob', db);

  // Stage 2: cada autor vê só o próprio card; a derivação é idêntica à do snapshot público.
  const baseStage2 = (await buildRoomSnapshotBase(room.id, db))!;
  for (const viewer of [alice, bob]) {
    assert.deepEqual(
      deriveRoomSnapshotForViewer(baseStage2, viewer.email),
      await getRoomSnapshot(room.id, viewer.email, db),
      `derive ≡ getRoomSnapshot para ${viewer.email} no estágio 2`,
    );
  }
  const aliceView2 = deriveRoomSnapshotForViewer(baseStage2, alice.email);
  assert.equal(aliceView2.cards.find((c) => c.id === cardAlice)?.content, 'Card da Alice');
  assert.equal(aliceView2.cards.find((c) => c.id === cardBob)?.redacted, true);
  const bobView2 = deriveRoomSnapshotForViewer(baseStage2, bob.email);
  assert.equal(bobView2.cards.find((c) => c.id === cardAlice)?.redacted, true);
  assert.equal(bobView2.cards.find((c) => c.id === cardBob)?.content, 'Card do Bob');

  // Stage 3: agrupa o card do Bob com um segundo card dele.
  await setRoomStage(room.id, alice.email, 3, db);
  const cardBob2 = await createCard(room.id, bob, 'bugs_hotfixes', 'Outro card do Bob', db);
  await moveOrClusterCard(
    room.id,
    bob.email,
    { cardId: cardBob2, targetColumnId: 'bugs_hotfixes', mergeWithCardId: cardBob },
    db,
  );

  // Stage 4: Bob vota no grupo e no card da Alice; Alice vota só no card dela.
  await setRoomStage(room.id, alice.email, 4, db);
  const clusterId = (await getRoomSnapshot(room.id, alice.email, db))!.clusters[0].id;
  await toggleVote(room.id, bob.email, 'cluster', clusterId, db);
  await toggleVote(room.id, bob.email, 'card', cardAlice, db);
  await toggleVote(room.id, alice.email, 'card', cardAlice, db);

  const baseStage4 = (await buildRoomSnapshotBase(room.id, db))!;
  const bobView4 = deriveRoomSnapshotForViewer(baseStage4, bob.email);
  const clusterForBob = bobView4.voteTargets.find((t) => t.id === clusterId)!;
  assert.equal(clusterForBob.voteCount, 1);
  assert.equal(clusterForBob.userVoted, true);
  const cardAliceForBob = bobView4.voteTargets.find((t) => t.id === cardAlice)!;
  assert.equal(cardAliceForBob.voteCount, 2);
  assert.equal(cardAliceForBob.userVoted, true);
  assert.equal(bobView4.cards.find((c) => c.id === cardAlice)?.userVoted, true);
  assert.equal(bobView4.cards.find((c) => c.id === cardBob)?.userVoted, false);
  assert.equal(bobView4.remainingVotes, 1);

  const aliceView4 = deriveRoomSnapshotForViewer(baseStage4, alice.email);
  const clusterForAlice = aliceView4.voteTargets.find((t) => t.id === clusterId)!;
  assert.equal(clusterForAlice.userVoted, false);
  assert.equal(aliceView4.cards.find((c) => c.id === cardAlice)?.userVoted, true);
  assert.equal(aliceView4.remainingVotes, 2);
  assert.deepEqual(
    deriveRoomSnapshotForViewer(baseStage4, alice.email),
    await getRoomSnapshot(room.id, alice.email, db),
    'derive ≡ getRoomSnapshot para Alice no estágio 4',
  );

  // Stage 5: ordenação por prioridade usa os totais resolvidos por espectador.
  await setRoomStage(room.id, alice.email, 5, db);
  const stage5 = (await getRoomSnapshot(room.id, bob.email, db))!;
  assert.equal(stage5.cards[0].id, cardAlice, 'card com 2 votos lidera a ordenação');
  assert.deepEqual(new Set(stage5.cards.slice(1).map((c) => c.id)), new Set([cardBob, cardBob2]));
});
