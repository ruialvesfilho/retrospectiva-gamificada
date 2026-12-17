import crypto from 'node:crypto';
import {
  calculateStreakMultiplier,
  computeBossHp,
  computeCooperativeBadges,
  DEFAULT_ROOM_THRESHOLDS,
  DEFAULT_TOPIC_THRESHOLDS,
  evaluateStageBudgetAlert,
  normalizeAlertLevel,
  parseAlertThresholds,
  redactBoardForUser,
  resolveAlertLevel,
  resolveVoteTotals,
  sortCardsByPriority,
} from '../../src/shared/retroLogic.ts';
import { RETRO_THEMES, STAGES } from '../../src/shared/retroThemes.ts';
import type {
  ActionItemRecord,
  AlertConfig,
  AlertLevel,
  AlertThresholds,
  AlertTimerKind,
  BadgeAward,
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
  VoteTargetRecord,
  VoteTargetType,
} from '../../src/shared/retroTypes.ts';
import { queryAll, queryOne, execute } from '../db/pool.ts';

export interface RoomScope {
  organizationId: string;
  squadId?: string;
  /** Alternativa a squadId: restringe às squads vinculadas do usuário. */
  squadIds?: string[];
}

interface RawRoomRow {
  id: string;
  organization_id: string | null;
  squad_id: string | null;
  facilitator_user_id: string | null;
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
  timer_started_at: number | null;
  stage_started_at: number | null;
  topic_timer_title: string | null;
  topic_timer_remaining_sec: number;
  topic_timer_running: number;
  topic_timer_updated_at: number;
  active_topic_card_id: string | null;
  active_topic_cluster_id: string | null;
  boss_hp: number;
  boss_max_hp: number;
  boss_defeated: number;
  power_up_damage: number;
  xp_earned: number;
  alert_sound_enabled: number;
  alert_thresholds_json: string | null;
  stage_budget_alerts_enabled: number;
  stage_budget_alert_stage: number;
  timer_alert_level: number;
  topic_alert_level: number;
  closed_at: string | null;
  created_at: string;
}

function getEffectiveRemaining(remaining: number, running: number, updatedAt: number): number {
  if (!running || !updatedAt) return Math.max(0, remaining);
  const elapsedSec = Math.floor((Date.now() - updatedAt) / 1000);
  return Math.max(0, remaining - Math.max(0, elapsedSec));
}

const ALERT_LEVELS: AlertLevel[] = ['none', 'warning', 'urgency', 'finished'];

function intToAlertLevel(value: number): AlertLevel {
  return ALERT_LEVELS[value] ?? 'none';
}

function alertLevelToInt(level: AlertLevel): number {
  const idx = ALERT_LEVELS.indexOf(level);
  return idx < 0 ? 0 : idx;
}

export async function listRooms(db?: string, scope?: RoomScope): Promise<RoomSummary[]> {
  const filters: string[] = [];
  const filterParams: unknown[] = [];
  if (scope?.organizationId) {
    filterParams.push(scope.organizationId);
    filters.push(`s.organization_id = $${filterParams.length}`);
  }
  if (scope?.squadId) {
    filterParams.push(scope.squadId);
    filters.push(`s.squad_id = $${filterParams.length}`);
  } else if (scope?.squadIds) {
    if (scope.squadIds.length === 0) {
      filters.push('FALSE');
    } else {
      filterParams.push(scope.squadIds);
      filters.push(`s.squad_id = ANY($${filterParams.length})`);
    }
  }
  const whereClause = filters.length > 0 ? `WHERE ${filters.join(' AND ')}` : '';
  const rows = (await queryAll<RawRoomRow & { active_participants: number; total_participants: number; action_count: number; completed_action_count: number; facilitator_name: string | null }>(
    `
    SELECT s.*,
      COALESCE(fu.name, fp.name, s.facilitator_email) as facilitator_name,
      (SELECT COUNT(*) FROM participantes p WHERE p.sala_id = s.id AND p.connected = 1) as active_participants,
      (SELECT COUNT(*) FROM participantes p WHERE p.sala_id = s.id) as total_participants,
      (SELECT COUNT(*) FROM plano_acao a WHERE a.sala_id = s.id) as action_count,
      (SELECT COUNT(*) FROM plano_acao a WHERE a.sala_id = s.id AND a.completed = 1) as completed_action_count
    FROM salas s
    LEFT JOIN users fu ON fu.id = s.facilitator_user_id
    LEFT JOIN participantes fp ON fp.sala_id = s.id AND fp.email = s.facilitator_email
    ${whereClause}
    ORDER BY s.created_at DESC
  `, filterParams, db));

  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    theme: (r.theme in RETRO_THEMES ? r.theme : 'deploy') as ThemeId,
    stage: Math.min(6, Math.max(1, r.stage)) as StageNumber,
    facilitatorEmail: r.facilitator_email,
    facilitatorName: r.facilitator_name ?? r.facilitator_email,
    facilitatorUserId: r.facilitator_user_id,
    previousRoomId: r.previous_room_id,
    streakMultiplier: r.streak_multiplier,
    maxVotesPerUser: r.max_votes_per_user,
    bossHp: r.boss_hp,
    bossMaxHp: r.boss_max_hp,
    bossDefeated: Boolean(r.boss_defeated),
    participantCount: r.active_participants || r.total_participants,
    actionCount: r.action_count,
    completedActionCount: r.completed_action_count,
    closedAt: r.closed_at,
    createdAt: r.created_at,
  }));
}

export async function createRoom(
  params: {
    name: string;
    theme: ThemeId;
    previousRoomId?: string | null;
    maxVotesPerUser?: number;
    facilitator: UserProfile;
    organizationId?: string;
    squadId?: string;
    facilitatorUserId?: string;
  },
  db?: string,
): Promise<RoomMetadata> {
  const id = `sprint-${crypto.randomBytes(4).toString('hex')}`;
  const now = new Date().toISOString();
  const cleanName = params.name.trim();
  if (!cleanName) {
    throw new Error('Dê um nome para a retrospectiva.');
  }
  const validTheme: ThemeId = params.theme in RETRO_THEMES ? params.theme : 'deploy';
  const maxVotes = Math.min(10, Math.max(1, Number(params.maxVotesPerUser || 3)));

  let streakMultiplier = 1.0;
  let streakReason = 'Sem sprint anterior vinculada';
  let previousRoomId: string | null = null;

  if (!params.organizationId || !params.squadId) {
    throw new Error('Organização e squad são obrigatórias para criar a retrospectiva.');
  }

  const facilitatorUserRow = params.facilitatorUserId
    ? { id: params.facilitatorUserId }
    : (await queryOne<{ id: string }>('SELECT id FROM users WHERE email = $1', [params.facilitator.email], db));
  const facilitatorUserId = facilitatorUserRow?.id ?? null;

  if (params.previousRoomId) {
    const prevRoom = (await queryOne<{ id: string; organization_id: string | null; squad_id: string | null }>('SELECT id, organization_id, squad_id FROM salas WHERE id = $1', [params.previousRoomId], db));

    // Streak e vínculo só dentro da mesma squad da nova sala.
    if (prevRoom && prevRoom.organization_id === params.organizationId && prevRoom.squad_id === params.squadId) {
      previousRoomId = prevRoom.id;
      const prevActions = (await queryAll<{ completed: number }>('SELECT completed FROM plano_acao WHERE sala_id = $1', [prevRoom.id], db));

      const streak = calculateStreakMultiplier(
        prevActions.map((a) => ({ completed: Boolean(a.completed) })),
      );
      streakMultiplier = streak.multiplier;
      streakReason = streak.reason;
    }
  }

  await execute(`
    INSERT INTO salas (
      id, name, theme, stage, facilitator_email, previous_room_id,
      streak_multiplier, streak_reason, max_votes_per_user,
      prep_minutes, execution_minutes, timer_remaining_sec, timer_running, timer_updated_at,
      stage_started_at,
      topic_timer_title, topic_timer_remaining_sec, topic_timer_running, topic_timer_updated_at,
      boss_hp, boss_max_hp, boss_defeated, power_up_damage, xp_earned, created_at,
      organization_id, squad_id, facilitator_user_id
    ) VALUES ($1, $2, $3, 1, $4, $5, $6, $7, $8, 15, 60, 3600, 0, $9, $10, NULL, 480, 0, $11, 100, 100, 0, 0, 0, $12, $13, $14, $15)
  `, [id, cleanName, validTheme, params.facilitator.email, previousRoomId, streakMultiplier, streakReason, maxVotes, Date.now(), Date.now(), Date.now(), now, params.organizationId, params.squadId, facilitatorUserId], db);

  await joinOrUpdateParticipant(id, params.facilitator, true, db, facilitatorUserId ?? undefined);
  const created = await getRoomRow(id, db);
  if (!created) {
    throw new Error('Falha ao criar sala');
  }
  return mapRoomRow(created);
}

export async function deleteRoom(
  roomId: string,
  requesterEmail: string,
  db?: string,
): Promise<'deleted' | 'not_found' | 'forbidden'> {
  const changes = await execute('DELETE FROM salas WHERE id = $1 AND facilitator_email = $2', [roomId, requesterEmail], db);

  if (changes > 0) {
    return 'deleted';
  }

  const roomExists = (await queryOne('SELECT 1 FROM salas WHERE id = $1', [roomId], db));
  return roomExists ? 'forbidden' : 'not_found';
}

export async function getRoomRow(roomId: string, db?: string): Promise<RawRoomRow | null> {
  const row = (await queryOne<RawRoomRow>('SELECT * FROM salas WHERE id = $1', [roomId], db));
  return row ?? null;
}

/** Linha da sala apenas quando ela pertence à organização informada. */
export async function getRoomRowInScope(
  roomId: string,
  organizationId: string,
  db?: string,
): Promise<RawRoomRow | null> {
  const row = (await queryOne<RawRoomRow>('SELECT * FROM salas WHERE id = $1 AND organization_id = $2', [roomId, organizationId], db));
  return row ?? null;
}

/**
 * True when the room has been closed (retrospective ended). All mutations must be
 * rejected while this holds; snapshot/export reads remain available.
 */
export async function isRoomClosed(roomId: string, db?: string): Promise<boolean> {
  const row = (await queryOne<{ closed_at: string | null }>('SELECT closed_at FROM salas WHERE id = $1', [roomId], db));
  return Boolean(row?.closed_at);
}

/** Throws when the room is closed; use at the start of any mutation entry point. */
export async function assertRoomOpen(roomId: string, db?: string): Promise<void> {
  if (await isRoomClosed(roomId, db)) {
    throw new Error('Esta retrospectiva foi encerrada e está disponível apenas para leitura.');
  }
}

/**
 * Facilitator-only closure restricted to stage 6. Idempotent: a repeated close keeps
 * the original `closed_at` timestamp and returns it unchanged.
 */
export async function closeRoom(
  roomId: string,
  requesterEmail: string,
  db?: string,
): Promise<{ closedAt: string; alreadyClosed: boolean }> {
  const room = await getRoomRow(roomId, db);
  if (!room) throw new Error('Sala não encontrada.');
  if (room.facilitator_email !== requesterEmail) {
    throw new Error('Apenas o facilitador pode encerrar a retrospectiva.');
  }
  if (room.closed_at) {
    return { closedAt: room.closed_at, alreadyClosed: true };
  }
  if (room.stage !== 6) {
    throw new Error('A retrospectiva só pode ser encerrada a partir do resumo (etapa 6).');
  }

  const closedAt = new Date().toISOString();
  const changes = await execute('UPDATE salas SET closed_at = $1 WHERE id = $2 AND closed_at IS NULL', [closedAt, roomId], db);

  if (changes === 0) {
    // Lost a race; read the winner's timestamp.
    const current = await getRoomRow(roomId, db);
    return { closedAt: current?.closed_at ?? closedAt, alreadyClosed: true };
  }
  return { closedAt, alreadyClosed: false };
}

function mapRoomRow(r: RawRoomRow): RoomMetadata {
  return {
    id: r.id,
    name: r.name,
    theme: (r.theme in RETRO_THEMES ? r.theme : 'deploy') as ThemeId,
    stage: Math.min(6, Math.max(1, r.stage)) as StageNumber,
    facilitatorEmail: r.facilitator_email,
    facilitatorUserId: r.facilitator_user_id,
    organizationId: r.organization_id,
    squadId: r.squad_id,
    previousRoomId: r.previous_room_id,
    streakMultiplier: r.streak_multiplier,
    streakReason: r.streak_reason,
    maxVotesPerUser: r.max_votes_per_user,
    prepMinutes: r.prep_minutes,
    executionMinutes: r.execution_minutes,
    timerRemainingSec: getEffectiveRemaining(r.timer_remaining_sec, r.timer_running, r.timer_updated_at),
    timerRunning: Boolean(r.timer_running),
    timerUpdatedAt: r.timer_updated_at,
    stageStartedAt: r.stage_started_at,
    topicTimerTitle: r.topic_timer_title,
    topicTimerRemainingSec: getEffectiveRemaining(
      r.topic_timer_remaining_sec,
      r.topic_timer_running,
      r.topic_timer_updated_at,
    ),
    topicTimerRunning: Boolean(r.topic_timer_running),
    topicTimerUpdatedAt: r.topic_timer_updated_at,
    activeTopicCardId: r.active_topic_card_id,
    activeTopicClusterId: r.active_topic_cluster_id,
    bossHp: r.boss_hp,
    bossMaxHp: r.boss_max_hp,
    bossDefeated: Boolean(r.boss_defeated),
    xpEarned: r.xp_earned,
    alertConfig: {
      soundEnabled: Boolean(r.alert_sound_enabled),
      stageBudgetAlertsEnabled: Boolean(r.stage_budget_alerts_enabled),
      thresholds: parseAlertThresholds(r.alert_thresholds_json, DEFAULT_ROOM_THRESHOLDS),
    },
    // Normalize against the current remaining time so a restarted timer or a
    // late joiner never receives a stale alert level.
    timerAlertLevel: normalizeAlertLevel(
      getEffectiveRemaining(r.timer_remaining_sec, r.timer_running, r.timer_updated_at),
      parseAlertThresholds(r.alert_thresholds_json, DEFAULT_ROOM_THRESHOLDS),
      intToAlertLevel(r.timer_alert_level),
    ),
    topicAlertLevel: normalizeAlertLevel(
      getEffectiveRemaining(r.topic_timer_remaining_sec, r.topic_timer_running, r.topic_timer_updated_at),
      parseAlertThresholds(r.alert_thresholds_json, DEFAULT_TOPIC_THRESHOLDS),
      intToAlertLevel(r.topic_alert_level),
    ),
    closedAt: r.closed_at,
    createdAt: r.created_at,
  };
}

export async function joinOrUpdateParticipant(
  roomId: string,
  user: UserProfile,
  connected: boolean,
  db?: string,
  linkedUserId?: string,
): Promise<void> {
  const resolvedUserId =
    linkedUserId ??
    (await queryOne<{ id: string }>('SELECT id FROM users WHERE email = $1', [user.email], db))?.id ??
    null;
  const existing = (await queryOne<{ id: string }>('SELECT id FROM participantes WHERE sala_id = $1 AND email = $2', [roomId, user.email], db));

  if (existing) {
    await execute(
      'UPDATE participantes SET name = $1, avatar = $2, connected = $3, user_id = COALESCE($4, user_id) WHERE id = $5', [user.name, user.avatar, connected ? 1 : 0, resolvedUserId, existing.id], db);
    return;
  }

  await execute(`
    INSERT INTO participantes (id, sala_id, user_id, email, name, avatar, connected, status, battery, commit_message, cluster_moves_count, joined_at)
    VALUES ($1, $2, $3, $4, $5, $6, $7, 'idle', 80, '', 0, $8)
  `, [`part-${crypto.randomBytes(5).toString('hex')}`, roomId, resolvedUserId, user.email, user.name, user.avatar, connected ? 1 : 0, new Date().toISOString()], db);
}

export async function setParticipantConnection(
  roomId: string,
  email: string,
  connected: boolean,
  db?: string,
): Promise<void> {
  await execute('UPDATE participantes SET connected = $1 WHERE sala_id = $2 AND email = $3', [connected ? 1 : 0, roomId, email], db);
}

export async function setParticipantStatus(
  roomId: string,
  email: string,
  status: ParticipantStatus,
  db?: string,
): Promise<boolean> {
  const changes = await execute(
    'UPDATE participantes SET status = $1 WHERE sala_id = $2 AND email = $3 AND status <> $1',
    [status, roomId, email],
    db,
  );
  return changes > 0;
}

export async function recalculateRoomBossAndXp(roomId: string, db?: string): Promise<{
  bossHp: number;
  bossDefeated: boolean;
  xpEarned: number;
}> {
  const room = await getRoomRow(roomId, db);
  if (!room) {
    return { bossHp: 100, bossDefeated: false, xpEarned: 0 };
  }

  const cardCount = ((await queryOne<{ c: number }>('SELECT COUNT(*) as c FROM cards WHERE sala_id = $1', [roomId], db))!).c;
  const clusterCount = ((await queryOne<{ c: number }>('SELECT COUNT(*) as c FROM clusters WHERE sala_id = $1', [roomId], db))!).c;
  const totalVotes = ((await queryOne<{ c: number }>('SELECT COUNT(*) as c FROM votos WHERE sala_id = $1', [roomId], db))!).c;
  const actionCount = ((await queryOne<{ c: number }>('SELECT COUNT(*) as c FROM plano_acao WHERE sala_id = $1', [roomId], db))!).c;
  const rotiCount = ((await queryOne<{ c: number }>('SELECT COUNT(*) as c FROM roti_votos WHERE sala_id = $1', [roomId], db))!).c;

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

  await execute(
    'UPDATE salas SET boss_hp = $1, boss_defeated = $2, xp_earned = $3 WHERE id = $4', [boss.hp, boss.defeated ? 1 : 0, xpEarned, roomId], db);

  return { bossHp: boss.hp, bossDefeated: boss.defeated, xpEarned };
}

export async function setRoomStage(
  roomId: string,
  requesterEmail: string,
  stage: StageNumber,
  db?: string,
): Promise<RoomMetadata> {
  const room = await getRoomRow(roomId, db);
  if (!room) throw new Error('Sala não encontrada.');
  await assertRoomOpen(roomId, db);
  if (room.facilitator_email !== requesterEmail) {
    throw new Error('Apenas o facilitador pode alterar a etapa da retrospectiva.');
  }

  const clampedStage = Math.min(6, Math.max(1, stage)) as StageNumber;
  // Each stage restarts its own budget clock; pacing compares against this.
  await execute('UPDATE salas SET stage = $1, stage_started_at = $2 WHERE id = $3', [clampedStage, Date.now(), roomId], db);
  await execute("UPDATE participantes SET status = 'idle' WHERE sala_id = $1", [roomId], db);
  await recalculateRoomBossAndXp(roomId, db);
  return mapRoomRow((await getRoomRow(roomId, db))!);
}

/**
 * Starts the persisted 60-minute room timer the first time the facilitator opens a
 * newly created room at the Check-in stage. The `timer_started_at` marker makes this
 * idempotent: participant joins, reconnects, and facilitator revisits never restart it.
 *
 * Returns true when this call actually started the timer.
 */
export async function ensureRoomTimerStartedOnFirstEntry(
  roomId: string,
  requesterEmail: string,
  db?: string,
): Promise<boolean> {
  const room = await getRoomRow(roomId, db);
  if (!room) return false;
  if (room.facilitator_email !== requesterEmail) return false;
  if (room.stage !== 1) return false;
  if (room.timer_started_at !== null) return false;

  const now = Date.now();
  // Conditional update keeps concurrent first loads idempotent.
  const changes = await execute(
    `UPDATE salas
       SET timer_started_at = $1, timer_remaining_sec = execution_minutes * 60,
           timer_running = 1, timer_updated_at = $2
       WHERE id = $3 AND timer_started_at IS NULL`, [now, now, roomId], db);

  return changes > 0;
}

export async function controlExecutionTimer(
  roomId: string,
  requesterEmail: string,
  action: 'start' | 'pause' | 'reset' | 'extend',
  db?: string,
  extendBySec = 300,
): Promise<void> {
  const room = await getRoomRow(roomId, db);
  if (!room) throw new Error('Sala não encontrada.');
  await assertRoomOpen(roomId, db);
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
    await execute(
      'UPDATE salas SET timer_remaining_sec = $1, timer_running = 1, timer_updated_at = $2 WHERE id = $3', [currentRem, now, roomId], db);
  } else if (action === 'pause') {
    await execute(
      'UPDATE salas SET timer_remaining_sec = $1, timer_running = 0, timer_updated_at = $2 WHERE id = $3', [currentRem, now, roomId], db);
  } else if (action === 'extend') {
    // Recovery action: add time to the shared session countdown. Extending
    // re-opens the alert ladder so the new window alerts again.
    const extended = Math.min(room.execution_minutes * 60 * 2, currentRem + Math.max(60, extendBySec));
    await execute(
      'UPDATE salas SET timer_remaining_sec = $1, timer_running = 1, timer_updated_at = $2, timer_alert_level = 0 WHERE id = $3', [extended, now, roomId], db);
  } else {
    // Reset makes every alert level eligible again for the new countdown.
    await execute(
      'UPDATE salas SET timer_remaining_sec = $1, timer_running = 0, timer_updated_at = $2, timer_alert_level = 0 WHERE id = $3', [room.execution_minutes * 60, now, roomId], db);
  }
}

export async function controlTopicTimer(
  roomId: string,
  requesterEmail: string,
  action: 'start' | 'pause' | 'reset' | 'select_topic' | 'shorten',
  payload?: {
    cardId?: string | null;
    clusterId?: string | null;
    title?: string | null;
    durationSec?: number;
  },
  db?: string,
): Promise<void> {
  const room = await getRoomRow(roomId, db);
  if (!room) throw new Error('Sala não encontrada.');
  await assertRoomOpen(roomId, db);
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
    const clusterId = payload?.clusterId ?? null;
    const cardId = payload?.cardId ?? null;
    // A group topic identifies the group; only fall back to a card when no group given.
    // A new topic restarts the alert ladder for the topic timer.
    await execute(
      `UPDATE salas
       SET active_topic_card_id = $1, active_topic_cluster_id = $2, topic_timer_title = $3,
           topic_timer_remaining_sec = $4, topic_timer_running = 1, topic_timer_updated_at = $5,
           topic_alert_level = 0
       WHERE id = $6`, [clusterId ? null : cardId, clusterId, payload?.title ?? null, dur, now, roomId], db);
  } else if (action === 'shorten') {
    // Recovery action: trim the current topic timer so discussion wraps sooner.
    const target = Math.min(1800, Math.max(60, payload?.durationSec ?? 180));
    const nextRemaining = Math.min(currentRem, target);
    await execute(
      `UPDATE salas
       SET topic_timer_remaining_sec = $1, topic_timer_running = 1, topic_timer_updated_at = $2,
           topic_alert_level = 0
       WHERE id = $3`, [nextRemaining, now, roomId], db);
  } else if (action === 'start') {
    await execute(
      'UPDATE salas SET topic_timer_remaining_sec = $1, topic_timer_running = 1, topic_timer_updated_at = $2 WHERE id = $3', [currentRem, now, roomId], db);
  } else if (action === 'pause') {
    await execute(
      'UPDATE salas SET topic_timer_remaining_sec = $1, topic_timer_running = 0, topic_timer_updated_at = $2 WHERE id = $3', [currentRem, now, roomId], db);
  } else {
    await execute(
      'UPDATE salas SET topic_timer_remaining_sec = 480, topic_timer_running = 0, topic_timer_updated_at = $1, topic_alert_level = 0 WHERE id = $2', [now, roomId], db);
  }
}

export interface TimerAlertRecord {
  roomId: string;
  timer: AlertTimerKind;
  level: AlertLevel;
  remainingSec: number;
}

export interface StageBudgetAlertRecord {
  roomId: string;
  stage: StageNumber;
  overBySec: number;
  budgetSec: number;
}

export interface AlertConfigUpdate {
  soundEnabled?: boolean;
  stageBudgetAlertsEnabled?: boolean;
  thresholds?: Partial<AlertThresholds>;
}

/**
 * Updates the room's alert configuration. Facilitator-only, rejected when the
 * room is closed. Persists thresholds as JSON so participants share one config.
 */
export async function updateAlertConfig(
  roomId: string,
  requesterEmail: string,
  update: AlertConfigUpdate,
  db?: string,
): Promise<AlertConfig> {
  const room = await getRoomRow(roomId, db);
  if (!room) throw new Error('Sala não encontrada.');
  await assertRoomOpen(roomId, db);
  if (room.facilitator_email !== requesterEmail) {
    throw new Error('Apenas o facilitador configura os alertas da retrospectiva.');
  }

  const current = parseAlertThresholds(room.alert_thresholds_json, DEFAULT_ROOM_THRESHOLDS);
  const nextThresholds = update.thresholds
    ? parseAlertThresholds(
      JSON.stringify({
        warningSec: update.thresholds.warningSec ?? current.warningSec,
        urgencySec: update.thresholds.urgencySec ?? current.urgencySec,
      }),
      current,
    )
    : current;

  const soundEnabled = update.soundEnabled ?? Boolean(room.alert_sound_enabled);
  const stageBudgetAlertsEnabled =
    update.stageBudgetAlertsEnabled ?? Boolean(room.stage_budget_alerts_enabled);

  await execute(
    `UPDATE salas
     SET alert_sound_enabled = $1, stage_budget_alerts_enabled = $2, alert_thresholds_json = $3
     WHERE id = $4`, [soundEnabled ? 1 : 0, stageBudgetAlertsEnabled ? 1 : 0, JSON.stringify(nextThresholds), roomId], db);

  return { soundEnabled, stageBudgetAlertsEnabled, thresholds: nextThresholds };
}

/**
 * Evaluates every active room timer and returns the alerts that should fire
 * now. Persists the emitted level so a level never fires twice for the same
 * countdown, and skips closed rooms entirely.
 */
export async function evaluateTimerAlerts(db?: string): Promise<TimerAlertRecord[]> {
  const rows = (await queryAll<RawRoomRow>(
    `SELECT * FROM salas
       WHERE closed_at IS NULL AND (timer_running = 1 OR topic_timer_running = 1)`, [], db));

  const alerts: TimerAlertRecord[] = [];

  for (const room of rows) {
    const thresholds = parseAlertThresholds(room.alert_thresholds_json, DEFAULT_ROOM_THRESHOLDS);
    const topicThresholds = parseAlertThresholds(
      room.alert_thresholds_json,
      DEFAULT_TOPIC_THRESHOLDS,
    );

    if (room.timer_running) {
      const remaining = getEffectiveRemaining(
        room.timer_remaining_sec,
        room.timer_running,
        room.timer_updated_at,
      );
      const lastLevel = intToAlertLevel(room.timer_alert_level);
      const level = resolveAlertLevel(remaining, thresholds, lastLevel);
      if (level !== 'none') {
        await execute('UPDATE salas SET timer_alert_level = $1 WHERE id = $2', [alertLevelToInt(level), room.id], db);
        alerts.push({ roomId: room.id, timer: 'room', level, remainingSec: remaining });
      }
      // Reaching zero stops the countdown (spec: the timer stops at zero).
      if (remaining <= 0) {
        await execute(
          'UPDATE salas SET timer_remaining_sec = 0, timer_running = 0, timer_updated_at = $1 WHERE id = $2', [Date.now(), room.id], db);
      }
    }

    if (room.topic_timer_running) {
      const remaining = getEffectiveRemaining(
        room.topic_timer_remaining_sec,
        room.topic_timer_running,
        room.topic_timer_updated_at,
      );
      const lastLevel = intToAlertLevel(room.topic_alert_level);
      const level = resolveAlertLevel(remaining, topicThresholds, lastLevel);
      if (level !== 'none') {
        await execute('UPDATE salas SET topic_alert_level = $1 WHERE id = $2', [alertLevelToInt(level), room.id], db);
        alerts.push({ roomId: room.id, timer: 'topic', level, remainingSec: remaining });
      }
      // Reaching zero stops the topic countdown too.
      if (remaining <= 0) {
        await execute(
          'UPDATE salas SET topic_timer_remaining_sec = 0, topic_timer_running = 0, topic_timer_updated_at = $1 WHERE id = $2', [Date.now(), room.id], db);
      }
    }
  }

  return alerts;
}

/**
 * Detects stages that have run past their own budget and fires at most once per
 * stage, tracked in `stage_budget_alert_stage`. Skipped for closed rooms and
 * when the facilitator disabled stage-budget alerts.
 */
export async function evaluateStageBudgetAlerts(db?: string): Promise<StageBudgetAlertRecord[]> {
  const rows = (await queryAll<RawRoomRow>(
    `SELECT * FROM salas
       WHERE closed_at IS NULL AND stage_budget_alerts_enabled = 1`, [], db));

  const now = Date.now();
  const alerts: StageBudgetAlertRecord[] = [];

  for (const room of rows) {
    if (!room.stage_started_at) continue;
    const stage = Math.min(6, Math.max(1, room.stage)) as StageNumber;
    const stageElapsedSec = Math.max(0, Math.floor((now - room.stage_started_at) / 1000));

    const result = evaluateStageBudgetAlert({
      currentStage: stage,
      stageElapsedSec,
      stages: STAGES,
      lastAlertedStage:
        room.stage_budget_alert_stage > 0
          ? (room.stage_budget_alert_stage as StageNumber)
          : null,
      enabled: Boolean(room.stage_budget_alerts_enabled),
    });

    if (!result) continue;

    await execute('UPDATE salas SET stage_budget_alert_stage = $1 WHERE id = $2', [result.stage, room.id], db);
    alerts.push({
      roomId: room.id,
      stage: result.stage,
      overBySec: result.overBySec,
      budgetSec: result.budgetSec,
    });
  }

  return alerts;
}

export async function submitRotiVote(
  roomId: string,
  email: string,
  score: number,
  comment: string,
  db?: string,
): Promise<void> {
  const safeScore = Math.min(5, Math.max(1, Math.round(score)));
  await assertRoomOpen(roomId, db);
  const existing = (await queryOne<{ id: string }>('SELECT id FROM roti_votos WHERE sala_id = $1 AND participante_email = $2', [roomId, email], db));

  if (existing) {
    await execute('UPDATE roti_votos SET score = $1, comment = $2 WHERE id = $3', [safeScore, comment.trim(), existing.id], db);
  } else {
    await execute(
      'INSERT INTO roti_votos (id, sala_id, participante_email, score, comment, created_at) VALUES ($1, $2, $3, $4, $5, $6)', [`roti-${crypto.randomBytes(4).toString('hex')}`, roomId, email, safeScore, comment.trim(), new Date().toISOString()], db);
  }

  await recalculateRoomBossAndXp(roomId, db);
}

export interface RoomVoteRecord {
  targetType: VoteTargetType;
  targetId: string;
  voterEmail: string;
}

/**
 * Montagem única dos dados da sala (Fase 5): todas as consultas partem daqui,
 * uma vez por distribuição. Campos por espectador são derivados em memória
 * por `deriveRoomSnapshotForViewer`, sem novas consultas.
 */
export interface RoomSnapshotBase {
  room: RoomMetadata;
  participants: ParticipantRecord[];
  kudos: KudosRecord[];
  clusters: ClusterRecord[];
  /** Cards com `userVoted=false` (placeholder; a derivação corrige por espectador). */
  cards: CardRecord[];
  allVotes: RoomVoteRecord[];
  actions: ActionItemRecord[];
  roti: RotiRecord[];
  badges: BadgeAward[];
  powerUps: PowerUpEvent[];
}

export async function buildRoomSnapshotBase(
  roomId: string,
  db?: string,
): Promise<RoomSnapshotBase | null> {
  const roomRow = await getRoomRow(roomId, db);
  if (!roomRow) return null;

  const room = mapRoomRow(roomRow);

  const participantRows = (await queryAll<{ email: string; user_id: string | null; name: string; avatar: string; connected: number; status: string; battery: number; commit_message: string; cluster_moves_count: number; joined_at: string; }>('SELECT * FROM participantes WHERE sala_id = $1 ORDER BY joined_at ASC', [roomId], db));

  const participants: ParticipantRecord[] = participantRows.map((p) => ({
    userId: p.user_id,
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

  const kudosRows = (await queryAll<{ id: string; sala_id: string; from_email: string; from_name: string; to_email: string; to_name: string; badge: string; message: string; created_at: string; }>('SELECT * FROM kudos WHERE sala_id = $1 ORDER BY created_at DESC', [roomId], db));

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

  const clusterRows = (await queryAll<{ id: string; sala_id: string; column_id: string; title: string; position: number; created_by: string; created_at: string; }>('SELECT * FROM clusters WHERE sala_id = $1 ORDER BY position ASC, created_at ASC', [roomId], db));

  const clusters: ClusterRecord[] = clusterRows.map((c) => ({
    id: c.id,
    roomId: c.sala_id,
    columnId: c.column_id,
    title: c.title,
    position: c.position,
    createdBy: c.created_by,
    createdAt: c.created_at,
  }));

  const cardRows = (await queryAll<{ id: string; sala_id: string; column_id: string; cluster_id: string | null; content: string; author_user_id: string | null; author_email: string; author_name: string; author_avatar: string; position: number; vote_count: number; created_at: string; }>(
    `
    SELECT c.*,
      (SELECT COUNT(*) FROM votos v
        WHERE v.target_type = 'card' AND v.target_id = c.id) as vote_count
    FROM cards c
    WHERE c.sala_id = $1
    ORDER BY c.position ASC, c.created_at ASC
  `, [roomId], db));

  const fullCards: CardRecord[] = cardRows.map((c) => ({
    id: c.id,
    roomId: c.sala_id,
    columnId: c.column_id,
    clusterId: c.cluster_id,
    content: c.content,
    authorUserId: c.author_user_id,
    authorEmail: c.author_email,
    authorName: c.author_name,
    authorAvatar: c.author_avatar as CardRecord['authorAvatar'],
    position: c.position,
    voteCount: c.vote_count,
    userVoted: false,
    createdAt: c.created_at,
  }));

  const voteRows = (await queryAll<{ target_type: VoteTargetType; target_id: string; participante_email: string }>(
    'SELECT target_type, target_id, participante_email FROM votos WHERE sala_id = $1',
    [roomId],
    db,
  ));
  const allVotes: RoomVoteRecord[] = voteRows.map((v) => ({
    targetType: v.target_type,
    targetId: v.target_id,
    voterEmail: v.participante_email,
  }));

  const actionRows = (await queryAll<{ id: string; sala_id: string; linked_card_id: string | null; linked_cluster_id: string | null; topic_label: string | null; title: string; acceptance_criteria: string; due_date: string; assignees_json: string; completed: number; created_by: string; created_at: string; }>('SELECT * FROM plano_acao WHERE sala_id = $1 ORDER BY created_at DESC', [roomId], db));

  const actions: ActionItemRecord[] = actionRows.map((a) => ({
    id: a.id,
    roomId: a.sala_id,
    linkedCardId: a.linked_card_id,
    linkedClusterId: a.linked_cluster_id,
    topicLabel: a.topic_label,
    title: a.title,
    acceptanceCriteria: a.acceptance_criteria,
    dueDate: a.due_date,
    assignees: safeParseStringArray(a.assignees_json),
    completed: Boolean(a.completed),
    createdBy: a.created_by,
    createdAt: a.created_at,
  }));

  const rotiRows = (await queryAll<{ sala_id: string; participante_email: string; score: number; comment: string; created_at: string; }>('SELECT * FROM roti_votos WHERE sala_id = $1 ORDER BY created_at ASC', [roomId], db));

  const roti: RotiRecord[] = rotiRows.map((r) => ({
    roomId: r.sala_id,
    participantEmail: r.participante_email,
    score: r.score,
    comment: r.comment,
    createdAt: r.created_at,
  }));

  const powerUpRows = (await queryAll<{ id: string; name: string; triggered_by: string; effect: string; created_at: number; }>('SELECT * FROM power_ups WHERE sala_id = $1 ORDER BY created_at DESC LIMIT 8', [roomId], db));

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
    cards: fullCards,
    allVotes,
    actions,
    roti,
    badges,
    powerUps,
  };
}

/**
 * Deriva, em memória e sem consultas, o snapshot de um espectador a partir
 * da montagem base: seus votos (`userVoted`), votos restantes, alvos de
 * voto (etapas ≥4) e a ocultação dos cards alheios na etapa de escrita.
 */
export function deriveRoomSnapshotForViewer(
  base: RoomSnapshotBase,
  viewerEmail: string,
): RoomSnapshot {
  const counts = new Map<string, { total: number; mine: number }>();
  const myCardVotes = new Set<string>();
  let usedVotes = 0;
  for (const vote of base.allVotes) {
    const key = `${vote.targetType}:${vote.targetId}`;
    const stat = counts.get(key) ?? { total: 0, mine: 0 };
    stat.total += 1;
    if (vote.voterEmail === viewerEmail) {
      stat.mine += 1;
      usedVotes += 1;
      if (vote.targetType === 'card') {
        myCardVotes.add(vote.targetId);
      }
    }
    counts.set(key, stat);
  }

  const cards: CardRecord[] = base.cards.map((card) =>
    myCardVotes.has(card.id) ? { ...card, userVoted: true } : card,
  );

  const voteTargets =
    base.room.stage >= 4 ? buildVoteTargetsFromCounts(counts, cards, base.clusters) : [];

  // Votes cast on a group live on the group, so grouped cards read zero from the
  // card query. Resolve the effective totals before ordering the board.
  const { cardTotals } = resolveVoteTotals({ cards, voteTargets });
  const orderedCards = base.room.stage >= 5 ? sortCardsByPriority(cards, cardTotals) : cards;
  const visibleCards = redactBoardForUser(orderedCards, base.room.stage, viewerEmail);

  return {
    room: base.room,
    participants: base.participants,
    kudos: base.kudos,
    clusters: base.clusters,
    cards: visibleCards,
    actions: base.actions,
    roti: base.roti,
    badges: base.badges,
    remainingVotes: Math.max(0, base.room.maxVotesPerUser - usedVotes),
    powerUps: base.powerUps,
    voteTargets,
  };
}

export async function getRoomSnapshot(
  roomId: string,
  viewerEmail: string,
  db?: string,
): Promise<RoomSnapshot | null> {
  const base = await buildRoomSnapshotBase(roomId, db);
  return base ? deriveRoomSnapshotForViewer(base, viewerEmail) : null;
}

/**
 * Builds the aggregate voting targets for a room: one target per group (cluster),
 * containing its member cards, plus one target per ungrouped card. Pure: totals
 * come from the votes already fetched in the base assembly.
 */
function buildVoteTargetsFromCounts(
  counts: Map<string, { total: number; mine: number }>,
  cards: CardRecord[],
  clusters: ClusterRecord[],
): VoteTargetRecord[] {
  const targets: VoteTargetRecord[] = [];
  const cardsByCluster = new Map<string, CardRecord[]>();

  for (const card of cards) {
    if (card.clusterId) {
      const list = cardsByCluster.get(card.clusterId) ?? [];
      list.push(card);
      cardsByCluster.set(card.clusterId, list);
    }
  }

  for (const cluster of clusters) {
    const members = cardsByCluster.get(cluster.id);
    if (!members || members.length === 0) continue;
    const stat = counts.get(`cluster:${cluster.id}`) ?? { total: 0, mine: 0 };
    targets.push({
      id: cluster.id,
      type: 'cluster',
      label: cluster.title,
      columnId: cluster.columnId,
      cardIds: members.map((c) => c.id),
      voteCount: stat.total,
      userVoted: stat.mine > 0,
    });
  }

  for (const card of cards) {
    if (card.clusterId) continue;
    const stat = counts.get(`card:${card.id}`) ?? { total: 0, mine: 0 };
    targets.push({
      id: card.id,
      type: 'card',
      label: card.content,
      columnId: card.columnId,
      cardIds: [card.id],
      voteCount: stat.total,
      userVoted: stat.mine > 0,
    });
  }

  return targets.sort((a, b) => b.voteCount - a.voteCount);
}

function safeParseStringArray(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}
