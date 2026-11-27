import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { initDatabase } from '../database.ts';
import {
  createActionItem,
  createCard,
  addKudos,
  moveOrClusterCard,
  toggleVote,
} from './boardService.ts';
import {
  createRoom,
  deleteRoom,
  getRoomSnapshot,
  joinOrUpdateParticipant,
  setRoomStage,
  submitRotiVote,
  triggerPowerUp,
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

test('end-to-end room privacy, clustering, anonymous voting limits, and streak multiplier', () => {
  const db = makeTempDb();

  // Seeded previous sprint has 2/2 completed actions -> 2.0x streak!
  const room = createRoom(
    {
      name: 'Sprint 42 — Core',
      theme: 'deploy',
      previousRoomId: 'sprint-41-core-api',
      maxVotesPerUser: 2,
      facilitator: alice,
    },
    db,
  );
  assert.equal(room.streakMultiplier, 2.0);

  joinOrUpdateParticipant(room.id, bob, true, db);
  addKudos(room.id, alice, bob.email, 'Apoio no deploy', 'Ajudou a investigar o alerta.', db);
  triggerPowerUp(room.id, alice, 'deep_dive', db);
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

  // Stage 4 anonymous voting limits
  setRoomStage(room.id, alice.email, 4, db);
  toggleVote(room.id, bob.email, c1, db);
  toggleVote(room.id, bob.email, c2, db);
  assert.throws(() => toggleVote(room.id, bob.email, c3, db), /Limite de 2 votos/);

  const afterVote = getRoomSnapshot(room.id, alice.email, db)!;
  assert.equal(afterVote.cards.find((c) => c.id === c2)!.voteCount, 1);
  assert.equal(afterVote.cards.find((c) => c.id === c2)!.userVoted, false);

  // Stage 5 multi-assignee action + Stage 6 ROTI & Boss defeat
  setRoomStage(room.id, alice.email, 5, db);
  createActionItem(
    room.id,
    alice.email,
    {
      title: 'Cache de dependencias no runner',
      acceptanceCriteria: 'CI < 3 min',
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
