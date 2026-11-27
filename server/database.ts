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
      topic_timer_title TEXT,
      topic_timer_remaining_sec INTEGER NOT NULL DEFAULT 480,
      topic_timer_running INTEGER NOT NULL DEFAULT 0,
      topic_timer_updated_at INTEGER NOT NULL DEFAULT 0,
      active_topic_card_id TEXT,
      boss_hp INTEGER NOT NULL DEFAULT 100,
      boss_max_hp INTEGER NOT NULL DEFAULT 100,
      boss_defeated INTEGER NOT NULL DEFAULT 0,
      power_up_damage INTEGER NOT NULL DEFAULT 0,
      xp_earned INTEGER NOT NULL DEFAULT 0,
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
      card_id TEXT NOT NULL,
      participante_email TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE(card_id, participante_email),
      FOREIGN KEY (sala_id) REFERENCES salas(id) ON DELETE CASCADE,
      FOREIGN KEY (card_id) REFERENCES cards(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS plano_acao (
      id TEXT PRIMARY KEY,
      sala_id TEXT NOT NULL,
      linked_card_id TEXT,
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

  // Ensure connected flags reset cleanly on server boot
  db.exec('UPDATE participantes SET connected = 0;');

  seedInitialHistoryIfEmpty(db);

  if (!customPath) {
    dbInstance = db;
  }
  return db;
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
