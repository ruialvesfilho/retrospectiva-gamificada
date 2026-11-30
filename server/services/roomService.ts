import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { getDb } from '../database.ts';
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
    closedAt: r.closed_at,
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
  const cleanName = params.name.trim();
  if (!cleanName) {
    throw new Error('Informe o nome da Sprint / Sala.');
  }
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
      stage_started_at,
      topic_timer_title, topic_timer_remaining_sec, topic_timer_running, topic_timer_updated_at,
      boss_hp, boss_max_hp, boss_defeated, power_up_damage, xp_earned, created_at
    ) VALUES (?, ?, ?, 1, ?, ?, ?, ?, ?, 15, 60, 3600, 0, ?, ?, NULL, 480, 0, ?, 100, 100, 0, 0, 0, ?)
  `).run(
    id,
    cleanName,
    validTheme,
    params.facilitator.email,
    previousRoomId,
    streakMultiplier,
    streakReason,
    maxVotes,
    Date.now(),
    Date.now(),
    now,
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

/**
 * True when the room has been closed (retrospective ended). All mutations must be
 * rejected while this holds; snapshot/export reads remain available.
 */
export function isRoomClosed(roomId: string, db: DatabaseSync = getDb()): boolean {
  const row = db.prepare('SELECT closed_at FROM salas WHERE id = ?').get(roomId) as
    | { closed_at: string | null }
    | undefined;
  return Boolean(row?.closed_at);
}

/** Throws when the room is closed; use at the start of any mutation entry point. */
export function assertRoomOpen(roomId: string, db: DatabaseSync = getDb()): void {
  if (isRoomClosed(roomId, db)) {
    throw new Error('Esta retrospectiva foi encerrada e está disponível apenas para leitura.');
  }
}

/**
 * Facilitator-only closure restricted to stage 6. Idempotent: a repeated close keeps
 * the original `closed_at` timestamp and returns it unchanged.
 */
export function closeRoom(
  roomId: string,
  requesterEmail: string,
  db: DatabaseSync = getDb(),
): { closedAt: string; alreadyClosed: boolean } {
  const room = getRoomRow(roomId, db);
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
  const result = db
    .prepare('UPDATE salas SET closed_at = ? WHERE id = ? AND closed_at IS NULL')
    .run(closedAt, roomId);

  if (result.changes === 0) {
    // Lost a race; read the winner's timestamp.
    const current = getRoomRow(roomId, db);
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
  assertRoomOpen(roomId, db);
  if (room.facilitator_email !== requesterEmail) {
    throw new Error('Apenas o facilitador pode alterar a etapa da retrospectiva.');
  }

  const clampedStage = Math.min(6, Math.max(1, stage)) as StageNumber;
  // Each stage restarts its own budget clock; pacing compares against this.
  db.prepare('UPDATE salas SET stage = ?, stage_started_at = ? WHERE id = ?').run(
    clampedStage,
    Date.now(),
    roomId,
  );
  db.prepare("UPDATE participantes SET status = 'idle' WHERE sala_id = ?").run(roomId);
  recalculateRoomBossAndXp(roomId, db);
  return mapRoomRow(getRoomRow(roomId, db)!);
}

/**
 * Starts the persisted 60-minute room timer the first time the facilitator opens a
 * newly created room at the Check-in stage. The `timer_started_at` marker makes this
 * idempotent: participant joins, reconnects, and facilitator revisits never restart it.
 *
 * Returns true when this call actually started the timer.
 */
export function ensureRoomTimerStartedOnFirstEntry(
  roomId: string,
  requesterEmail: string,
  db: DatabaseSync = getDb(),
): boolean {
  const room = getRoomRow(roomId, db);
  if (!room) return false;
  if (room.facilitator_email !== requesterEmail) return false;
  if (room.stage !== 1) return false;
  if (room.timer_started_at !== null) return false;

  const now = Date.now();
  // Conditional update keeps concurrent first loads idempotent.
  const result = db
    .prepare(
      `UPDATE salas
       SET timer_started_at = ?, timer_remaining_sec = execution_minutes * 60,
           timer_running = 1, timer_updated_at = ?
       WHERE id = ? AND timer_started_at IS NULL`,
    )
    .run(now, now, roomId);

  return result.changes > 0;
}

export function controlExecutionTimer(
  roomId: string,
  requesterEmail: string,
  action: 'start' | 'pause' | 'reset' | 'extend',
  db: DatabaseSync = getDb(),
  extendBySec = 300,
): void {
  const room = getRoomRow(roomId, db);
  if (!room) throw new Error('Sala não encontrada.');
  assertRoomOpen(roomId, db);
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
  } else if (action === 'extend') {
    // Recovery action: add time to the shared session countdown. Extending
    // re-opens the alert ladder so the new window alerts again.
    const extended = Math.min(room.execution_minutes * 60 * 2, currentRem + Math.max(60, extendBySec));
    db.prepare(
      'UPDATE salas SET timer_remaining_sec = ?, timer_running = 1, timer_updated_at = ?, timer_alert_level = 0 WHERE id = ?',
    ).run(extended, now, roomId);
  } else {
    // Reset makes every alert level eligible again for the new countdown.
    db.prepare(
      'UPDATE salas SET timer_remaining_sec = ?, timer_running = 0, timer_updated_at = ?, timer_alert_level = 0 WHERE id = ?',
    ).run(room.execution_minutes * 60, now, roomId);
  }
}

export function controlTopicTimer(
  roomId: string,
  requesterEmail: string,
  action: 'start' | 'pause' | 'reset' | 'select_topic' | 'shorten',
  payload?: {
    cardId?: string | null;
    clusterId?: string | null;
    title?: string | null;
    durationSec?: number;
  },
  db: DatabaseSync = getDb(),
): void {
  const room = getRoomRow(roomId, db);
  if (!room) throw new Error('Sala não encontrada.');
  assertRoomOpen(roomId, db);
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
    db.prepare(
      `UPDATE salas
       SET active_topic_card_id = ?, active_topic_cluster_id = ?, topic_timer_title = ?,
           topic_timer_remaining_sec = ?, topic_timer_running = 1, topic_timer_updated_at = ?,
           topic_alert_level = 0
       WHERE id = ?`,
    ).run(clusterId ? null : cardId, clusterId, payload?.title ?? null, dur, now, roomId);
  } else if (action === 'shorten') {
    // Recovery action: trim the current topic timer so discussion wraps sooner.
    const target = Math.min(1800, Math.max(60, payload?.durationSec ?? 180));
    const nextRemaining = Math.min(currentRem, target);
    db.prepare(
      `UPDATE salas
       SET topic_timer_remaining_sec = ?, topic_timer_running = 1, topic_timer_updated_at = ?,
           topic_alert_level = 0
       WHERE id = ?`,
    ).run(nextRemaining, now, roomId);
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
      'UPDATE salas SET topic_timer_remaining_sec = 480, topic_timer_running = 0, topic_timer_updated_at = ?, topic_alert_level = 0 WHERE id = ?',
    ).run(now, roomId);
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
export function updateAlertConfig(
  roomId: string,
  requesterEmail: string,
  update: AlertConfigUpdate,
  db: DatabaseSync = getDb(),
): AlertConfig {
  const room = getRoomRow(roomId, db);
  if (!room) throw new Error('Sala não encontrada.');
  assertRoomOpen(roomId, db);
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

  db.prepare(
    `UPDATE salas
     SET alert_sound_enabled = ?, stage_budget_alerts_enabled = ?, alert_thresholds_json = ?
     WHERE id = ?`,
  ).run(
    soundEnabled ? 1 : 0,
    stageBudgetAlertsEnabled ? 1 : 0,
    JSON.stringify(nextThresholds),
    roomId,
  );

  return { soundEnabled, stageBudgetAlertsEnabled, thresholds: nextThresholds };
}

/**
 * Evaluates every active room timer and returns the alerts that should fire
 * now. Persists the emitted level so a level never fires twice for the same
 * countdown, and skips closed rooms entirely.
 */
export function evaluateTimerAlerts(db: DatabaseSync = getDb()): TimerAlertRecord[] {
  const rows = db
    .prepare(
      `SELECT * FROM salas
       WHERE closed_at IS NULL AND (timer_running = 1 OR topic_timer_running = 1)`,
    )
    .all() as unknown as RawRoomRow[];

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
        db.prepare('UPDATE salas SET timer_alert_level = ? WHERE id = ?').run(
          alertLevelToInt(level),
          room.id,
        );
        alerts.push({ roomId: room.id, timer: 'room', level, remainingSec: remaining });
      }
      // Reaching zero stops the countdown (spec: the timer stops at zero).
      if (remaining <= 0) {
        db.prepare(
          'UPDATE salas SET timer_remaining_sec = 0, timer_running = 0, timer_updated_at = ? WHERE id = ?',
        ).run(Date.now(), room.id);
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
        db.prepare('UPDATE salas SET topic_alert_level = ? WHERE id = ?').run(
          alertLevelToInt(level),
          room.id,
        );
        alerts.push({ roomId: room.id, timer: 'topic', level, remainingSec: remaining });
      }
      // Reaching zero stops the topic countdown too.
      if (remaining <= 0) {
        db.prepare(
          'UPDATE salas SET topic_timer_remaining_sec = 0, topic_timer_running = 0, topic_timer_updated_at = ? WHERE id = ?',
        ).run(Date.now(), room.id);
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
export function evaluateStageBudgetAlerts(db: DatabaseSync = getDb()): StageBudgetAlertRecord[] {
  const rows = db
    .prepare(
      `SELECT * FROM salas
       WHERE closed_at IS NULL AND stage_budget_alerts_enabled = 1`,
    )
    .all() as unknown as RawRoomRow[];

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

    db.prepare('UPDATE salas SET stage_budget_alert_stage = ? WHERE id = ?').run(
      result.stage,
      room.id,
    );
    alerts.push({
      roomId: room.id,
      stage: result.stage,
      overBySec: result.overBySec,
      budgetSec: result.budgetSec,
    });
  }

  return alerts;
}

export function submitRotiVote(
  roomId: string,
  email: string,
  score: number,
  comment: string,
  db: DatabaseSync = getDb(),
): void {
  const safeScore = Math.min(5, Math.max(1, Math.round(score)));
  assertRoomOpen(roomId, db);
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
      (SELECT COUNT(*) FROM votos v
        WHERE v.target_type = 'card' AND v.target_id = c.id) as vote_count,
      (SELECT COUNT(*) FROM votos v
        WHERE v.target_type = 'card' AND v.target_id = c.id AND v.participante_email = ?) as user_voted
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

  const voteTargets =
    room.stage >= 4 ? buildVoteTargets(roomId, viewerEmail, fullCards, clusters, db) : [];

  // Votes cast on a group live on the group, so grouped cards read zero from the
  // card query. Resolve the effective totals before ordering the board.
  const { cardTotals } = resolveVoteTotals({ cards: fullCards, voteTargets });
  const orderedCards = room.stage >= 5 ? sortCardsByPriority(fullCards, cardTotals) : fullCards;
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
      linked_cluster_id: string | null;
      topic_label: string | null;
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
    voteTargets,
  };
}

/**
 * Builds the aggregate voting targets for a room: one target per group (cluster),
 * containing its member cards, plus one target per ungrouped card.
 */
function buildVoteTargets(
  roomId: string,
  viewerEmail: string,
  cards: CardRecord[],
  clusters: ClusterRecord[],
  db: DatabaseSync,
): VoteTargetRecord[] {
  const counts = new Map<string, { total: number; mine: number }>();
  const rows = db
    .prepare(
      `SELECT target_type, target_id,
              COUNT(*) as total,
              SUM(CASE WHEN participante_email = ? THEN 1 ELSE 0 END) as mine
       FROM votos WHERE sala_id = ?
       GROUP BY target_type, target_id`,
    )
    .all(viewerEmail, roomId) as Array<{
      target_type: VoteTargetType;
      target_id: string;
      total: number;
      mine: number;
    }>;
  for (const r of rows) {
    counts.set(`${r.target_type}:${r.target_id}`, { total: r.total, mine: r.mine });
  }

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
