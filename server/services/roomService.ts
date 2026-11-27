import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { getDb } from '../database.ts';
import {
  calculateStreakMultiplier,
  computeBossHp,
  computeCooperativeBadges,
  redactBoardForUser,
  sortCardsByPriority,
} from '../../src/shared/retroLogic.ts';
import { RETRO_THEMES, POWER_UPS } from '../../src/shared/retroThemes.ts';
import type {
  ActionItemRecord,
  CardRecord,
  ClusterRecord,
  KudosRecord,
  ParticipantRecord,
  ParticipantStatus,
  PowerUpEvent,
  RoomMetadata,
  RoomSnapshot,
  RoomSummary,
  RotiRecord,
  StageNumber,
  ThemeId,
  UserProfile,
} from '../../src/shared/retroTypes.ts';

interface RawRoomRow {
  id: string;
  name: string;
  theme: string;
  stage: number;
  facilitator_email: string;
  previous_room_id: string | null;
  streak_multiplier: number;
  streak_reason: string;
  max_votes_per_user: number;
  prep_minutes: number;
  execution_minutes: number;
  timer_remaining_sec: number;
  timer_running: number;
  timer_updated_at: number;
  topic_timer_title: string | null;
  topic_timer_remaining_sec: number;
  topic_timer_running: number;
  topic_timer_updated_at: number;
  active_topic_card_id: string | null;
  boss_hp: number;
  boss_max_hp: number;
  boss_defeated: number;
  power_up_damage: number;
  xp_earned: number;
  created_at: string;
}

function getEffectiveRemaining(remaining: number, running: number, updatedAt: number): number {
  if (!running || !updatedAt) return Math.max(0, remaining);
  const elapsedSec = Math.floor((Date.now() - updatedAt) / 1000);
  return Math.max(0, remaining - Math.max(0, elapsedSec));
}

export function listRooms(db: DatabaseSync = getDb()): RoomSummary[] {
  const rows = db
    .prepare(
      `
    SELECT s.*,
      (SELECT COUNT(*) FROM participantes p WHERE p.sala_id = s.id AND p.connected = 1) as active_participants,
      (SELECT COUNT(*) FROM participantes p WHERE p.sala_id = s.id) as total_participants,
      (SELECT COUNT(*) FROM plano_acao a WHERE a.sala_id = s.id) as action_count,
      (SELECT COUNT(*) FROM plano_acao a WHERE a.sala_id = s.id AND a.completed = 1) as completed_action_count
    FROM salas s
    ORDER BY s.created_at DESC
  `,
    )
    .all() as unknown as Array<
    RawRoomRow & {
      active_participants: number;
      total_participants: number;
      action_count: number;
      completed_action_count: number;
    }
  >;

  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    theme: (r.theme in RETRO_THEMES ? r.theme : 'deploy') as ThemeId,
    stage: Math.min(6, Math.max(1, r.stage)) as StageNumber,
    facilitatorEmail: r.facilitator_email,
    previousRoomId: r.previous_room_id,
    streakMultiplier: r.streak_multiplier,
    maxVotesPerUser: r.max_votes_per_user,
    bossHp: r.boss_hp,
    bossMaxHp: r.boss_max_hp,
    bossDefeated: Boolean(r.boss_defeated),
    participantCount: r.active_participants || r.total_participants,
    actionCount: r.action_count,
    completedActionCount: r.completed_action_count,
    createdAt: r.created_at,
  }));
}

export function createRoom(
  params: {
    name: string;
    theme: ThemeId;
    previousRoomId?: string | null;
    maxVotesPerUser?: number;
    facilitator: UserProfile;
  },
  db: DatabaseSync = getDb(),
): RoomMetadata {
  const id = `sprint-${crypto.randomBytes(4).toString('hex')}`;
  const now = new Date().toISOString();
  const validTheme: ThemeId = params.theme in RETRO_THEMES ? params.theme : 'deploy';
  const maxVotes = Math.min(10, Math.max(1, Number(params.maxVotesPerUser || 3)));

  let streakMultiplier = 1.0;
  let streakReason = 'Sem sprint anterior vinculada';
  let previousRoomId: string | null = null;

  if (params.previousRoomId) {
    const prevRoom = db
      .prepare('SELECT id FROM salas WHERE id = ?')
      .get(params.previousRoomId) as { id: string } | undefined;

    if (prevRoom) {
      previousRoomId = prevRoom.id;
      const prevActions = db
        .prepare('SELECT completed FROM plano_acao WHERE sala_id = ?')
        .all(prevRoom.id) as Array<{ completed: number }>;

      const streak = calculateStreakMultiplier(
        prevActions.map((a) => ({ completed: Boolean(a.completed) })),
      );
      streakMultiplier = streak.multiplier;
      streakReason = streak.reason;
    }
  }

  db.prepare(`
    INSERT INTO salas (
      id, name, theme, stage, facilitator_email, previous_room_id,
      streak_multiplier, streak_reason, max_votes_per_user,
      prep_minutes, execution_minutes, timer_remaining_sec, timer_running, timer_updated_at,
      topic_timer_title, topic_timer_remaining_sec, topic_timer_running, topic_timer_updated_at,
      boss_hp, boss_max_hp, boss_defeated, power_up_damage, xp_earned, created_at
    ) VALUES (?, ?, ?, 1, ?, ?, ?, ?, ?, 15, 60, 3600, 0, ?, NULL, 480, 0, ?, 100, 100, 0, 0, 0, ?)
  `).run(
    id,
    params.name.trim(),
    validTheme,
    params.facilitator.email,
    previousRoomId,
    streakMultiplier,
    streakReason,
    maxVotes,
    Date.now(),
    Date.now(),
    now,
  );

  joinOrUpdateParticipant(id, params.facilitator, true, db);
  const created = getRoomRow(id, db);
  if (!created) {
    throw new Error('Falha ao criar sala');
  }
  return mapRoomRow(created);
}

export function deleteRoom(
  roomId: string,
  requesterEmail: string,
  db: DatabaseSync = getDb(),
): 'deleted' | 'not_found' | 'forbidden' {
  const result = db
    .prepare('DELETE FROM salas WHERE id = ? AND facilitator_email = ?')
    .run(roomId, requesterEmail);

  if (result.changes > 0) {
    return 'deleted';
  }

  const roomExists = db.prepare('SELECT 1 FROM salas WHERE id = ?').get(roomId);
  return roomExists ? 'forbidden' : 'not_found';
}

export function getRoomRow(roomId: string, db: DatabaseSync = getDb()): RawRoomRow | null {
  const row = db.prepare('SELECT * FROM salas WHERE id = ?').get(roomId) as RawRoomRow | undefined;
  return row ?? null;
}

function mapRoomRow(r: RawRoomRow): RoomMetadata {
  return {
    id: r.id,
    name: r.name,
    theme: (r.theme in RETRO_THEMES ? r.theme : 'deploy') as ThemeId,
    stage: Math.min(6, Math.max(1, r.stage)) as StageNumber,
    facilitatorEmail: r.facilitator_email,
    previousRoomId: r.previous_room_id,
    streakMultiplier: r.streak_multiplier,
    streakReason: r.streak_reason,
    maxVotesPerUser: r.max_votes_per_user,
    prepMinutes: r.prep_minutes,
    executionMinutes: r.execution_minutes,
    timerRemainingSec: getEffectiveRemaining(r.timer_remaining_sec, r.timer_running, r.timer_updated_at),
    timerRunning: Boolean(r.timer_running),
    timerUpdatedAt: r.timer_updated_at,
    topicTimerTitle: r.topic_timer_title,
    topicTimerRemainingSec: getEffectiveRemaining(
      r.topic_timer_remaining_sec,
      r.topic_timer_running,
      r.topic_timer_updated_at,
    ),
    topicTimerRunning: Boolean(r.topic_timer_running),
    topicTimerUpdatedAt: r.topic_timer_updated_at,
    activeTopicCardId: r.active_topic_card_id,
    bossHp: r.boss_hp,
    bossMaxHp: r.boss_max_hp,
    bossDefeated: Boolean(r.boss_defeated),
    xpEarned: r.xp_earned,
    createdAt: r.created_at,
  };
}

export function joinOrUpdateParticipant(
  roomId: string,
  user: UserProfile,
  connected: boolean,
  db: DatabaseSync = getDb(),
): void {
  const existing = db
    .prepare('SELECT id FROM participantes WHERE sala_id = ? AND email = ?')
    .get(roomId, user.email) as { id: string } | undefined;

  if (existing) {
    db.prepare(
      'UPDATE participantes SET name = ?, avatar = ?, connected = ? WHERE id = ?',
    ).run(user.name, user.avatar, connected ? 1 : 0, existing.id);
    return;
  }

  db.prepare(`
    INSERT INTO participantes (id, sala_id, email, name, avatar, connected, status, battery, commit_message, cluster_moves_count, joined_at)
    VALUES (?, ?, ?, ?, ?, ?, 'idle', 80, '', 0, ?)
  `).run(
    `part-${crypto.randomBytes(5).toString('hex')}`,
    roomId,
    user.email,
    user.name,
    user.avatar,
    connected ? 1 : 0,
    new Date().toISOString(),
  );
}

export function setParticipantConnection(
  roomId: string,
  email: string,
  connected: boolean,
  db: DatabaseSync = getDb(),
): void {
  db.prepare('UPDATE participantes SET connected = ? WHERE sala_id = ? AND email = ?').run(
    connected ? 1 : 0,
    roomId,
    email,
  );
}

export function setParticipantStatus(
  roomId: string,
  email: string,
  status: ParticipantStatus,
  db: DatabaseSync = getDb(),
): void {
  db.prepare('UPDATE participantes SET status = ? WHERE sala_id = ? AND email = ?').run(
    status,
    roomId,
    email,
  );
}

export function recalculateRoomBossAndXp(roomId: string, db: DatabaseSync = getDb()): {
  bossHp: number;
  bossDefeated: boolean;
  xpEarned: number;
} {
  const room = getRoomRow(roomId, db);
  if (!room) {
    return { bossHp: 100, bossDefeated: false, xpEarned: 0 };
  }

  const cardCount = (db.prepare('SELECT COUNT(*) as c FROM cards WHERE sala_id = ?').get(roomId) as { c: number }).c;
  const clusterCount = (db.prepare('SELECT COUNT(*) as c FROM clusters WHERE sala_id = ?').get(roomId) as { c: number }).c;
  const totalVotes = (db.prepare('SELECT COUNT(*) as c FROM votos WHERE sala_id = ?').get(roomId) as { c: number }).c;
  const actionCount = (db.prepare('SELECT COUNT(*) as c FROM plano_acao WHERE sala_id = ?').get(roomId) as { c: number }).c;
  const rotiCount = (db.prepare('SELECT COUNT(*) as c FROM roti_votos WHERE sala_id = ?').get(roomId) as { c: number }).c;

  const boss = computeBossHp({
    cardCount,
    clusterCount,
    totalVotes,
    actionCount,
    rotiCount,
    stage: Math.min(6, Math.max(1, room.stage)) as StageNumber,
    powerUpDamage: room.power_up_damage,
    streakMultiplier: room.streak_multiplier,
    maxHp: room.boss_max_hp,
  });

  const baseXp =
    cardCount * 15 +
    clusterCount * 25 +
    totalVotes * 10 +
    actionCount * 40 +
    rotiCount * 20 +
    (boss.defeated ? 120 : 0);
  const xpEarned = Math.round(baseXp * room.streak_multiplier);

  db.prepare(
    'UPDATE salas SET boss_hp = ?, boss_defeated = ?, xp_earned = ? WHERE id = ?',
  ).run(boss.hp, boss.defeated ? 1 : 0, xpEarned, roomId);

  return { bossHp: boss.hp, bossDefeated: boss.defeated, xpEarned };
}

export function setRoomStage(
  roomId: string,
  requesterEmail: string,
  stage: StageNumber,
  db: DatabaseSync = getDb(),
): RoomMetadata {
  const room = getRoomRow(roomId, db);
  if (!room) throw new Error('Sala não encontrada.');
  if (room.facilitator_email !== requesterEmail) {
    throw new Error('Apenas o facilitador pode alterar a etapa da retrospectiva.');
  }

  const clampedStage = Math.min(6, Math.max(1, stage)) as StageNumber;
  db.prepare('UPDATE salas SET stage = ? WHERE id = ?').run(clampedStage, roomId);
  db.prepare("UPDATE participantes SET status = 'idle' WHERE sala_id = ?").run(roomId);
  recalculateRoomBossAndXp(roomId, db);
  return mapRoomRow(getRoomRow(roomId, db)!);
}

export function controlExecutionTimer(
  roomId: string,
  requesterEmail: string,
  action: 'start' | 'pause' | 'reset',
  db: DatabaseSync = getDb(),
): void {
  const room = getRoomRow(roomId, db);
  if (!room) throw new Error('Sala não encontrada.');
  if (room.facilitator_email !== requesterEmail) {
    throw new Error('Apenas o facilitador controla o cronômetro principal.');
  }

  const now = Date.now();
  const currentRem = getEffectiveRemaining(
    room.timer_remaining_sec,
    room.timer_running,
    room.timer_updated_at,
  );

  if (action === 'start') {
    db.prepare(
      'UPDATE salas SET timer_remaining_sec = ?, timer_running = 1, timer_updated_at = ? WHERE id = ?',
    ).run(currentRem, now, roomId);
  } else if (action === 'pause') {
    db.prepare(
      'UPDATE salas SET timer_remaining_sec = ?, timer_running = 0, timer_updated_at = ? WHERE id = ?',
    ).run(currentRem, now, roomId);
  } else {
    db.prepare(
      'UPDATE salas SET timer_remaining_sec = ?, timer_running = 0, timer_updated_at = ? WHERE id = ?',
    ).run(room.execution_minutes * 60, now, roomId);
  }
}

export function controlTopicTimer(
  roomId: string,
  requesterEmail: string,
  action: 'start' | 'pause' | 'reset' | 'select_topic',
  payload?: { cardId?: string | null; title?: string | null; durationSec?: number },
  db: DatabaseSync = getDb(),
): void {
  const room = getRoomRow(roomId, db);
  if (!room) throw new Error('Sala não encontrada.');
  if (room.facilitator_email !== requesterEmail) {
    throw new Error('Apenas o facilitador controla o timer do tópico.');
  }

  const now = Date.now();
  const currentRem = getEffectiveRemaining(
    room.topic_timer_remaining_sec,
    room.topic_timer_running,
    room.topic_timer_updated_at,
  );

  if (action === 'select_topic') {
    const dur = Math.min(1800, Math.max(60, payload?.durationSec ?? 480));
    db.prepare(
      `UPDATE salas
       SET active_topic_card_id = ?, topic_timer_title = ?, topic_timer_remaining_sec = ?,
           topic_timer_running = 1, topic_timer_updated_at = ?
       WHERE id = ?`,
    ).run(payload?.cardId ?? null, payload?.title ?? null, dur, now, roomId);
  } else if (action === 'start') {
    db.prepare(
      'UPDATE salas SET topic_timer_remaining_sec = ?, topic_timer_running = 1, topic_timer_updated_at = ? WHERE id = ?',
    ).run(currentRem, now, roomId);
  } else if (action === 'pause') {
    db.prepare(
      'UPDATE salas SET topic_timer_remaining_sec = ?, topic_timer_running = 0, topic_timer_updated_at = ? WHERE id = ?',
    ).run(currentRem, now, roomId);
  } else {
    db.prepare(
      'UPDATE salas SET topic_timer_remaining_sec = 480, topic_timer_running = 0, topic_timer_updated_at = ? WHERE id = ?',
    ).run(now, roomId);
  }
}

export function triggerPowerUp(
  roomId: string,
  user: UserProfile,
  powerUpId: string,
  db: DatabaseSync = getDb(),
): PowerUpEvent {
  const room = getRoomRow(roomId, db);
  if (!room) throw new Error('Sala não encontrada.');

  const found = POWER_UPS.find((p) => p.id === powerUpId) ?? POWER_UPS[0];
  const now = Date.now();

  if (found.id === 'extra_time') {
    const currentRem = getEffectiveRemaining(
      room.topic_timer_remaining_sec,
      room.topic_timer_running,
      room.topic_timer_updated_at,
    );
    db.prepare(
      'UPDATE salas SET topic_timer_remaining_sec = ?, topic_timer_updated_at = ? WHERE id = ?',
    ).run(currentRem + 120, now, roomId);
  } else if (found.id === 'deep_dive') {
    db.prepare('UPDATE salas SET power_up_damage = power_up_damage + 15 WHERE id = ?').run(roomId);
    recalculateRoomBossAndXp(roomId, db);
  }

  const evt: PowerUpEvent = {
    id: `pu-${crypto.randomBytes(4).toString('hex')}`,
    name: found.name,
    triggeredBy: user.name,
    effect: found.effect,
    timestamp: now,
  };

  db.prepare(
    'INSERT INTO power_ups (id, sala_id, name, triggered_by, effect, created_at) VALUES (?, ?, ?, ?, ?, ?)',
  ).run(evt.id, roomId, evt.name, evt.triggeredBy, evt.effect, evt.timestamp);

  return evt;
}

export function submitRotiVote(
  roomId: string,
  email: string,
  score: number,
  comment: string,
  db: DatabaseSync = getDb(),
): void {
  const safeScore = Math.min(5, Math.max(1, Math.round(score)));
  const existing = db
    .prepare('SELECT id FROM roti_votos WHERE sala_id = ? AND participante_email = ?')
    .get(roomId, email) as { id: string } | undefined;

  if (existing) {
    db.prepare('UPDATE roti_votos SET score = ?, comment = ? WHERE id = ?').run(
      safeScore,
      comment.trim(),
      existing.id,
    );
  } else {
    db.prepare(
      'INSERT INTO roti_votos (id, sala_id, participante_email, score, comment, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    ).run(
      `roti-${crypto.randomBytes(4).toString('hex')}`,
      roomId,
      email,
      safeScore,
      comment.trim(),
      new Date().toISOString(),
    );
  }

  recalculateRoomBossAndXp(roomId, db);
}

export function getRoomSnapshot(
  roomId: string,
  viewerEmail: string,
  db: DatabaseSync = getDb(),
): RoomSnapshot | null {
  const roomRow = getRoomRow(roomId, db);
  if (!roomRow) return null;

  const room = mapRoomRow(roomRow);

  const participantRows = db
    .prepare('SELECT * FROM participantes WHERE sala_id = ? ORDER BY joined_at ASC')
    .all(roomId) as Array<{
    email: string;
    name: string;
    avatar: string;
    connected: number;
    status: string;
    battery: number;
    commit_message: string;
    cluster_moves_count: number;
    joined_at: string;
  }>;

  const participants: ParticipantRecord[] = participantRows.map((p) => ({
    email: p.email,
    name: p.name,
    avatar: p.avatar as ParticipantRecord['avatar'],
    connected: Boolean(p.connected),
    status: (p.status as ParticipantStatus) || 'idle',
    battery: p.battery,
    commitMessage: p.commit_message,
    clusterMovesCount: p.cluster_moves_count,
    joinedAt: p.joined_at,
  }));

  const kudosRows = db
    .prepare('SELECT * FROM kudos WHERE sala_id = ? ORDER BY created_at DESC')
    .all(roomId) as Array<{
    id: string;
    sala_id: string;
    from_email: string;
    from_name: string;
    to_email: string;
    to_name: string;
    badge: string;
    message: string;
    created_at: string;
  }>;

  const kudos: KudosRecord[] = kudosRows.map((k) => ({
    id: k.id,
    roomId: k.sala_id,
    fromEmail: k.from_email,
    fromName: k.from_name,
    toEmail: k.to_email,
    toName: k.to_name,
    badge: k.badge,
    message: k.message,
    createdAt: k.created_at,
  }));

  const clusterRows = db
    .prepare('SELECT * FROM clusters WHERE sala_id = ? ORDER BY position ASC, created_at ASC')
    .all(roomId) as Array<{
    id: string;
    sala_id: string;
    column_id: string;
    title: string;
    position: number;
    created_by: string;
    created_at: string;
  }>;

  const clusters: ClusterRecord[] = clusterRows.map((c) => ({
    id: c.id,
    roomId: c.sala_id,
    columnId: c.column_id,
    title: c.title,
    position: c.position,
    createdBy: c.created_by,
    createdAt: c.created_at,
  }));

  const cardRows = db
    .prepare(
      `
    SELECT c.*,
      (SELECT COUNT(*) FROM votos v WHERE v.card_id = c.id) as vote_count,
      (SELECT COUNT(*) FROM votos v WHERE v.card_id = c.id AND v.participante_email = ?) as user_voted
    FROM cards c
    WHERE c.sala_id = ?
    ORDER BY c.position ASC, c.created_at ASC
  `,
    )
    .all(viewerEmail, roomId) as Array<{
    id: string;
    sala_id: string;
    column_id: string;
    cluster_id: string | null;
    content: string;
    author_email: string;
    author_name: string;
    author_avatar: string;
    position: number;
    vote_count: number;
    user_voted: number;
    created_at: string;
  }>;

  const fullCards: CardRecord[] = cardRows.map((c) => ({
    id: c.id,
    roomId: c.sala_id,
    columnId: c.column_id,
    clusterId: c.cluster_id,
    content: c.content,
    authorEmail: c.author_email,
    authorName: c.author_name,
    authorAvatar: c.author_avatar as CardRecord['authorAvatar'],
    position: c.position,
    voteCount: c.vote_count,
    userVoted: Boolean(c.user_voted),
    createdAt: c.created_at,
  }));

  const orderedCards = room.stage >= 5 ? sortCardsByPriority(fullCards) : fullCards;
  const visibleCards = redactBoardForUser(orderedCards, room.stage, viewerEmail);

  const usedVotes = (
    db
      .prepare('SELECT COUNT(*) as c FROM votos WHERE sala_id = ? AND participante_email = ?')
      .get(roomId, viewerEmail) as { c: number }
  ).c;

  const actionRows = db
    .prepare('SELECT * FROM plano_acao WHERE sala_id = ? ORDER BY created_at DESC')
    .all(roomId) as Array<{
    id: string;
    sala_id: string;
    linked_card_id: string | null;
    title: string;
    acceptance_criteria: string;
    due_date: string;
    assignees_json: string;
    completed: number;
    created_by: string;
    created_at: string;
  }>;

  const actions: ActionItemRecord[] = actionRows.map((a) => ({
    id: a.id,
    roomId: a.sala_id,
    linkedCardId: a.linked_card_id,
    title: a.title,
    acceptanceCriteria: a.acceptance_criteria,
    dueDate: a.due_date,
    assignees: safeParseStringArray(a.assignees_json),
    completed: Boolean(a.completed),
    createdBy: a.created_by,
    createdAt: a.created_at,
  }));

  const rotiRows = db
    .prepare('SELECT * FROM roti_votos WHERE sala_id = ? ORDER BY created_at ASC')
    .all(roomId) as Array<{
    sala_id: string;
    participante_email: string;
    score: number;
    comment: string;
    created_at: string;
  }>;

  const roti: RotiRecord[] = rotiRows.map((r) => ({
    roomId: r.sala_id,
    participantEmail: r.participante_email,
    score: r.score,
    comment: r.comment,
    createdAt: r.created_at,
  }));

  const powerUpRows = db
    .prepare('SELECT * FROM power_ups WHERE sala_id = ? ORDER BY created_at DESC LIMIT 8')
    .all(roomId) as Array<{
    id: string;
    name: string;
    triggered_by: string;
    effect: string;
    created_at: number;
  }>;

  const powerUps: PowerUpEvent[] = powerUpRows.map((p) => ({
    id: p.id,
    name: p.name,
    triggeredBy: p.triggered_by,
    effect: p.effect,
    timestamp: p.created_at,
  }));

  const badges = computeCooperativeBadges({
    cards: room.stage === 2 ? [] : fullCards,
    clusters,
    kudos,
    actions,
    participants,
  });

  return {
    room,
    participants,
    kudos,
    clusters,
    cards: visibleCards,
    actions,
    roti,
    badges,
    remainingVotes: Math.max(0, room.maxVotesPerUser - usedVotes),
    powerUps,
  };
}

function safeParseStringArray(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}
