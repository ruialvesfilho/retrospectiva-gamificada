import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

let dbInstance: DatabaseSync | null = null;

export function getDbPath(): string {
  const dataDir = path.resolve(process.cwd(), 'data');
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }
  return path.join(dataDir, 'retrospective.db');
}

export function initDatabase(customPath?: string): DatabaseSync {
  if (dbInstance && !customPath) {
    return dbInstance;
  }

  const dbPath = customPath ?? getDbPath();
  const db = new DatabaseSync(dbPath);

  db.exec('PRAGMA journal_mode=WAL;');
  db.exec('PRAGMA foreign_keys=ON;');
  db.exec('PRAGMA busy_timeout=5000;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS salas (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      theme TEXT NOT NULL DEFAULT 'deploy',
      stage INTEGER NOT NULL DEFAULT 1,
      facilitator_email TEXT NOT NULL,
      previous_room_id TEXT,
      streak_multiplier REAL NOT NULL DEFAULT 1.0,
      streak_reason TEXT NOT NULL DEFAULT 'Sem sprint anterior vinculada',
      max_votes_per_user INTEGER NOT NULL DEFAULT 3,
      prep_minutes INTEGER NOT NULL DEFAULT 15,
      execution_minutes INTEGER NOT NULL DEFAULT 60,
      timer_remaining_sec INTEGER NOT NULL DEFAULT 3600,
      timer_running INTEGER NOT NULL DEFAULT 0,
      timer_updated_at INTEGER NOT NULL DEFAULT 0,
      timer_started_at INTEGER,
      stage_started_at INTEGER,
      topic_timer_title TEXT,
      topic_timer_remaining_sec INTEGER NOT NULL DEFAULT 480,
      topic_timer_running INTEGER NOT NULL DEFAULT 0,
      topic_timer_updated_at INTEGER NOT NULL DEFAULT 0,
      active_topic_card_id TEXT,
      active_topic_cluster_id TEXT,
      boss_hp INTEGER NOT NULL DEFAULT 100,
      boss_max_hp INTEGER NOT NULL DEFAULT 100,
      boss_defeated INTEGER NOT NULL DEFAULT 0,
      power_up_damage INTEGER NOT NULL DEFAULT 0,
      xp_earned INTEGER NOT NULL DEFAULT 0,
      alert_sound_enabled INTEGER NOT NULL DEFAULT 1,
      alert_thresholds_json TEXT,
      stage_budget_alerts_enabled INTEGER NOT NULL DEFAULT 1,
      stage_budget_alert_stage INTEGER NOT NULL DEFAULT 0,
      timer_alert_level INTEGER NOT NULL DEFAULT 0,
      topic_alert_level INTEGER NOT NULL DEFAULT 0,
      closed_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS participantes (
      id TEXT PRIMARY KEY,
      sala_id TEXT NOT NULL,
      email TEXT NOT NULL,
      name TEXT NOT NULL,
      avatar TEXT NOT NULL DEFAULT 'terminal',
      connected INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'idle',
      battery INTEGER NOT NULL DEFAULT 80,
      commit_message TEXT NOT NULL DEFAULT '',
      cluster_moves_count INTEGER NOT NULL DEFAULT 0,
      joined_at TEXT NOT NULL,
      UNIQUE(sala_id, email),
      FOREIGN KEY (sala_id) REFERENCES salas(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS kudos (
      id TEXT PRIMARY KEY,
      sala_id TEXT NOT NULL,
      from_email TEXT NOT NULL,
      from_name TEXT NOT NULL,
      to_email TEXT NOT NULL,
      to_name TEXT NOT NULL,
      badge TEXT NOT NULL,
      message TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (sala_id) REFERENCES salas(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS clusters (
      id TEXT PRIMARY KEY,
      sala_id TEXT NOT NULL,
      column_id TEXT NOT NULL,
      title TEXT NOT NULL,
      position INTEGER NOT NULL DEFAULT 0,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (sala_id) REFERENCES salas(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS cards (
      id TEXT PRIMARY KEY,
      sala_id TEXT NOT NULL,
      column_id TEXT NOT NULL,
      cluster_id TEXT,
      content TEXT NOT NULL,
      author_email TEXT NOT NULL,
      author_name TEXT NOT NULL,
      author_avatar TEXT NOT NULL DEFAULT 'terminal',
      position INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY (sala_id) REFERENCES salas(id) ON DELETE CASCADE,
      FOREIGN KEY (cluster_id) REFERENCES clusters(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS votos (
      id TEXT PRIMARY KEY,
      sala_id TEXT NOT NULL,
      target_type TEXT NOT NULL DEFAULT 'card',
      target_id TEXT NOT NULL,
      participante_email TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE(target_type, target_id, participante_email),
      FOREIGN KEY (sala_id) REFERENCES salas(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS plano_acao (
      id TEXT PRIMARY KEY,
      sala_id TEXT NOT NULL,
      linked_card_id TEXT,
      linked_cluster_id TEXT,
      topic_label TEXT,
      title TEXT NOT NULL,
      acceptance_criteria TEXT NOT NULL DEFAULT '',
      due_date TEXT NOT NULL DEFAULT '',
      assignees_json TEXT NOT NULL DEFAULT '[]',
      completed INTEGER NOT NULL DEFAULT 0,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (sala_id) REFERENCES salas(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS roti_votos (
      id TEXT PRIMARY KEY,
      sala_id TEXT NOT NULL,
      participante_email TEXT NOT NULL,
      score INTEGER NOT NULL,
      comment TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      UNIQUE(sala_id, participante_email),
      FOREIGN KEY (sala_id) REFERENCES salas(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS power_ups (
      id TEXT PRIMARY KEY,
      sala_id TEXT NOT NULL,
      name TEXT NOT NULL,
      triggered_by TEXT NOT NULL,
      effect TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (sala_id) REFERENCES salas(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_participantes_sala ON participantes(sala_id);
    CREATE INDEX IF NOT EXISTS idx_cards_sala ON cards(sala_id);
    CREATE INDEX IF NOT EXISTS idx_votos_sala_email ON votos(sala_id, participante_email);
    CREATE INDEX IF NOT EXISTS idx_plano_acao_sala ON plano_acao(sala_id);
  `);

  applyAdditiveMigrations(db);

  // Ensure connected flags reset cleanly on server boot
  db.exec('UPDATE participantes SET connected = 0;');

  seedInitialHistoryIfEmpty(db);

  if (!customPath) {
    dbInstance = db;
  }
  return db;
}

function applyAdditiveMigrations(db: DatabaseSync): void {
  db.exec('BEGIN');
  try {
    const columns = db.prepare('PRAGMA table_info(salas)').all() as Array<{ name: string }>;
    const hasTimerStartedAt = columns.some((c) => c.name === 'timer_started_at');

    if (!hasTimerStartedAt) {
      db.exec('ALTER TABLE salas ADD COLUMN timer_started_at INTEGER;');
      // Backfill legacy rooms whose timer was already used so revisits do not restart it.
      db.exec(
        'UPDATE salas SET timer_started_at = timer_updated_at WHERE timer_started_at IS NULL AND timer_updated_at > 0;',
      );
    }

    if (!columns.some((c) => c.name === 'closed_at')) {
      db.exec('ALTER TABLE salas ADD COLUMN closed_at TEXT;');
    }

    // Time-alert configuration and last-emitted levels (see add-timer-alerts).
    if (!columns.some((c) => c.name === 'alert_sound_enabled')) {
      db.exec('ALTER TABLE salas ADD COLUMN alert_sound_enabled INTEGER NOT NULL DEFAULT 1;');
    }
    if (!columns.some((c) => c.name === 'alert_thresholds_json')) {
      db.exec('ALTER TABLE salas ADD COLUMN alert_thresholds_json TEXT;');
    }
    if (!columns.some((c) => c.name === 'stage_budget_alerts_enabled')) {
      db.exec('ALTER TABLE salas ADD COLUMN stage_budget_alerts_enabled INTEGER NOT NULL DEFAULT 1;');
    }
    if (!columns.some((c) => c.name === 'timer_alert_level')) {
      db.exec('ALTER TABLE salas ADD COLUMN timer_alert_level INTEGER NOT NULL DEFAULT 0;');
    }
    if (!columns.some((c) => c.name === 'topic_alert_level')) {
      db.exec('ALTER TABLE salas ADD COLUMN topic_alert_level INTEGER NOT NULL DEFAULT 0;');
    }

    // Stage-budget pacing needs the moment the current stage began.
    if (!columns.some((c) => c.name === 'stage_started_at')) {
      db.exec('ALTER TABLE salas ADD COLUMN stage_started_at INTEGER;');
      // Epoch ms, matching every other timestamp column in `salas`.
      db.exec(
        "UPDATE salas SET stage_started_at = CAST(strftime('%s','now') AS INTEGER) * 1000 WHERE stage_started_at IS NULL;",
      );
    }
    if (!columns.some((c) => c.name === 'stage_budget_alert_stage')) {
      db.exec('ALTER TABLE salas ADD COLUMN stage_budget_alert_stage INTEGER NOT NULL DEFAULT 0;');
    }

    migrateVotesToTargetModel(db);
    migrateActionTopicLinks(db);

    // Index depends on target columns; create it only after migration guarantees them.
    db.exec(
      'CREATE INDEX IF NOT EXISTS idx_votos_target ON votos(sala_id, target_type, target_id);',
    );

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

/**
 * Additive, repeatable migration for group/card/sprint action topic links.
 * - Adds `linked_cluster_id` and `topic_label` to `plano_acao` when missing.
 * - Backfills `topic_label` for existing card-linked actions so historical
 *   actions remain readable (label snapshot = card content at migration time).
 * - Leaves acceptance-criteria data untouched.
 */
function migrateActionTopicLinks(db: DatabaseSync): void {
  const actionCols = db.prepare('PRAGMA table_info(plano_acao)').all() as Array<{ name: string }>;
  if (actionCols.length === 0) return;
  const names = new Set(actionCols.map((c) => c.name));

  if (!names.has('linked_cluster_id')) {
    db.exec('ALTER TABLE plano_acao ADD COLUMN linked_cluster_id TEXT;');
  }
  if (!names.has('topic_label')) {
    db.exec('ALTER TABLE plano_acao ADD COLUMN topic_label TEXT;');
  }

  // Backfill label snapshots for legacy card-linked actions that lack one.
  db.exec(`
    UPDATE plano_acao
    SET topic_label = (SELECT c.content FROM cards c WHERE c.id = plano_acao.linked_card_id)
    WHERE topic_label IS NULL
      AND linked_card_id IS NOT NULL
      AND EXISTS (SELECT 1 FROM cards c WHERE c.id = plano_acao.linked_card_id);
  `);

  // Room active topic gains an optional group reference for group discussions.
  const roomCols = db.prepare('PRAGMA table_info(salas)').all() as Array<{ name: string }>;
  if (!roomCols.some((c) => c.name === 'active_topic_cluster_id')) {
    db.exec('ALTER TABLE salas ADD COLUMN active_topic_cluster_id TEXT;');
  }
}

/**
 * Repeatable migration from the legacy card-only `votos(card_id)` table to the
 * target model `votos(target_type, target_id)`.
 *
 * - Ungrouped card votes become `card` targets (unchanged meaning).
 * - Votes on cards that belong to a group become one `cluster` target per
 *   participant, keeping the earliest vote record so duplicates collapse.
 * - Totals are recomputed from the migrated rows.
 */
function migrateVotesToTargetModel(db: DatabaseSync): void {
  const voteCols = db.prepare('PRAGMA table_info(votos)').all() as Array<{ name: string }>;
  if (voteCols.length === 0) return;
  const isLegacy = voteCols.some((c) => c.name === 'card_id');
  if (!isLegacy) return;

  db.exec(`
    CREATE TABLE IF NOT EXISTS votos_target (
      id TEXT PRIMARY KEY,
      sala_id TEXT NOT NULL,
      target_type TEXT NOT NULL DEFAULT 'card',
      target_id TEXT NOT NULL,
      participante_email TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE(target_type, target_id, participante_email),
      FOREIGN KEY (sala_id) REFERENCES salas(id) ON DELETE CASCADE
    );
  `);

  // Ungrouped cards keep their individual card vote.
  db.exec(`
    INSERT OR IGNORE INTO votos_target (id, sala_id, target_type, target_id, participante_email, created_at)
    SELECT v.id, v.sala_id, 'card', v.card_id, v.participante_email, v.created_at
    FROM votos v
    JOIN cards c ON c.id = v.card_id
    WHERE c.cluster_id IS NULL
    ORDER BY v.created_at ASC, v.id ASC;
  `);

  // Grouped cards collapse into one cluster vote per participant (earliest wins).
  db.exec(`
    INSERT OR IGNORE INTO votos_target (id, sala_id, target_type, target_id, participante_email, created_at)
    SELECT v.id, v.sala_id, 'cluster', c.cluster_id, v.participante_email, v.created_at
    FROM votos v
    JOIN cards c ON c.id = v.card_id
    WHERE c.cluster_id IS NOT NULL
    ORDER BY v.created_at ASC, v.id ASC;
  `);

  db.exec('DROP TABLE votos;');
  db.exec('ALTER TABLE votos_target RENAME TO votos;');
  db.exec(
    'CREATE INDEX IF NOT EXISTS idx_votos_sala_email ON votos(sala_id, participante_email);',
  );
  db.exec('CREATE INDEX IF NOT EXISTS idx_votos_target ON votos(sala_id, target_type, target_id);');
}

function seedInitialHistoryIfEmpty(db: DatabaseSync): void {
  const row = db.prepare('SELECT COUNT(*) as total FROM salas').get() as { total: number };
  if (row.total > 0) {
    return;
  }

  const now = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const prevRoomId = 'sprint-41-core-api';

  db.prepare(`
    INSERT INTO salas (
      id, name, theme, stage, facilitator_email, previous_room_id,
      streak_multiplier, streak_reason, max_votes_per_user,
      prep_minutes, execution_minutes, timer_remaining_sec, timer_running, timer_updated_at,
      boss_hp, boss_max_hp, boss_defeated, xp_earned, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    prevRoomId,
    'Sprint 41 — Checkout & Observabilidade',
    'deploy',
    6,
    'techlead@suaempresa.com.br',
    null,
    1.5,
    'Combo 1.5x ativo (Sprint 40)',
    3,
    15,
    60,
    420,
    0,
    Date.now(),
    0,
    100,
    1,
    480,
    now,
  );

  db.prepare(`
    INSERT INTO participantes (id, sala_id, email, name, avatar, connected, status, battery, commit_message, cluster_moves_count, joined_at)
    VALUES (?, ?, ?, ?, ?, 0, 'ready', ?, ?, ?, ?)
  `).run(
    'p-seed-1',
    prevRoomId,
    'techlead@suaempresa.com.br',
    'Clara Mendes',
    'rocket',
    90,
    'feat: zerar latência p99 no gateway de pagamentos',
    4,
    now,
  );

  db.prepare(`
    INSERT INTO participantes (id, sala_id, email, name, avatar, connected, status, battery, commit_message, cluster_moves_count, joined_at)
    VALUES (?, ?, ?, ?, ?, 0, 'ready', ?, ?, ?, ?)
  `).run(
    'p-seed-2',
    prevRoomId,
    'dev@suaempresa.com.br',
    'Lucas Andrade',
    'terminal',
    85,
    'fix: eliminar race condition no worker de filas',
    2,
    now,
  );

  db.prepare(`
    INSERT INTO plano_acao (id, sala_id, linked_card_id, title, acceptance_criteria, due_date, assignees_json, completed, created_by, created_at)
    VALUES (?, ?, null, ?, ?, ?, ?, 1, ?, ?)
  `).run(
    'act-seed-1',
    prevRoomId,
    'Adicionar healthcheck de readiness no deploy canary',
    'Pipeline bloqueia rollback automático se /readyz falhar',
    '2026-11-20',
    JSON.stringify(['techlead@suaempresa.com.br', 'dev@suaempresa.com.br']),
    'techlead@suaempresa.com.br',
    now,
  );

  db.prepare(`
    INSERT INTO plano_acao (id, sala_id, linked_card_id, title, acceptance_criteria, due_date, assignees_json, completed, created_by, created_at)
    VALUES (?, ?, null, ?, ?, ?, ?, 1, ?, ?)
  `).run(
    'act-seed-2',
    prevRoomId,
    'Padronizar mocks de integração no CI paralelo',
    'Reduzir tempo de suíte E2E para menos de 4 minutos',
    '2026-11-22',
    JSON.stringify(['dev@suaempresa.com.br']),
    'techlead@suaempresa.com.br',
    now,
  );

  db.prepare(`
    INSERT INTO roti_votos (id, sala_id, participante_email, score, comment, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run('roti-seed-1', prevRoomId, 'techlead@suaempresa.com.br', 5, 'Excelente foco em ações objetivas.', now);
}

export function getDb(): DatabaseSync {
  return initDatabase();
}
