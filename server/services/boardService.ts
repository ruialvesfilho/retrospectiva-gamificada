import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { getDb } from '../database.ts';
import { getRoomRow, recalculateRoomBossAndXp } from './roomService.ts';
import type { UserProfile } from '../../src/shared/retroTypes.ts';

export function submitCheckin(
  roomId: string,
  email: string,
  battery: number,
  commitMessage: string,
  db: DatabaseSync = getDb(),
): void {
  const safeBattery = Math.min(100, Math.max(0, Math.round(battery)));
  const cleanCommit = commitMessage.trim().slice(0, 180);
  db.prepare(
    `UPDATE participantes
     SET battery = ?, commit_message = ?, status = 'ready'
     WHERE sala_id = ? AND email = ?`,
  ).run(safeBattery, cleanCommit, roomId, email);
}

export function addKudos(
  roomId: string,
  fromUser: UserProfile,
  toEmail: string,
  badge: string,
  message: string,
  db: DatabaseSync = getDb(),
): void {
  const target = db
    .prepare('SELECT name, email FROM participantes WHERE sala_id = ? AND email = ?')
    .get(roomId, toEmail) as { name: string; email: string } | undefined;

  const toName = target?.name ?? toEmail.split('@')[0];
  db.prepare(
    `INSERT INTO kudos (id, sala_id, from_email, from_name, to_email, to_name, badge, message, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    `kudo-${crypto.randomBytes(4).toString('hex')}`,
    roomId,
    fromUser.email,
    fromUser.name,
    toEmail,
    toName,
    badge.trim() || 'PR Aprovado com Louvor',
    message.trim().slice(0, 240),
    new Date().toISOString(),
  );
}

export function createCard(
  roomId: string,
  author: UserProfile,
  columnId: string,
  content: string,
  db: DatabaseSync = getDb(),
): string {
  const trimmed = content.trim().slice(0, 500);
  if (!trimmed) {
    throw new Error('O conteúdo do card não pode ser vazio.');
  }

  const maxPosRow = db
    .prepare('SELECT COALESCE(MAX(position), -1) as max_pos FROM cards WHERE sala_id = ? AND column_id = ?')
    .get(roomId, columnId) as { max_pos: number };

  const id = `card-${crypto.randomBytes(5).toString('hex')}`;
  db.prepare(
    `INSERT INTO cards (id, sala_id, column_id, cluster_id, content, author_email, author_name, author_avatar, position, created_at)
     VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    roomId,
    columnId,
    trimmed,
    author.email,
    author.name,
    author.avatar,
    maxPosRow.max_pos + 1,
    new Date().toISOString(),
  );

  recalculateRoomBossAndXp(roomId, db);
  return id;
}

export function deleteCard(
  roomId: string,
  requesterEmail: string,
  cardId: string,
  db: DatabaseSync = getDb(),
): void {
  const room = getRoomRow(roomId, db);
  if (!room) throw new Error('Sala não encontrada.');

  const card = db
    .prepare('SELECT id, author_email FROM cards WHERE id = ? AND sala_id = ?')
    .get(cardId, roomId) as { id: string; author_email: string } | undefined;

  if (!card) return;
  if (card.author_email !== requesterEmail && room.facilitator_email !== requesterEmail) {
    throw new Error('Sem permissão para remover este card.');
  }

  db.prepare('DELETE FROM cards WHERE id = ? AND sala_id = ?').run(cardId, roomId);
  recalculateRoomBossAndXp(roomId, db);
}

export function moveOrClusterCard(
  roomId: string,
  actorEmail: string,
  payload: {
    cardId: string;
    targetColumnId: string;
    targetClusterId?: string | null;
    mergeWithCardId?: string | null;
    newPosition?: number;
  },
  db: DatabaseSync = getDb(),
): void {
  const card = db
    .prepare('SELECT * FROM cards WHERE id = ? AND sala_id = ?')
    .get(payload.cardId, roomId) as
    | { id: string; column_id: string; cluster_id: string | null }
    | undefined;
  if (!card) return;

  if (payload.mergeWithCardId && payload.mergeWithCardId !== payload.cardId) {
    const targetCard = db
      .prepare('SELECT id, column_id, cluster_id FROM cards WHERE id = ? AND sala_id = ?')
      .get(payload.mergeWithCardId, roomId) as
      | { id: string; column_id: string; cluster_id: string | null }
      | undefined;

    if (targetCard) {
      let clusterId = targetCard.cluster_id;
      if (!clusterId) {
        const countClusters = (
          db.prepare('SELECT COUNT(*) as c FROM clusters WHERE sala_id = ?').get(roomId) as { c: number }
        ).c;
        clusterId = `cl-${crypto.randomBytes(4).toString('hex')}`;
        db.prepare(
          `INSERT INTO clusters (id, sala_id, column_id, title, position, created_by, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
        ).run(
          clusterId,
          roomId,
          targetCard.column_id,
          `Grupo Temático #${countClusters + 1}`,
          countClusters,
          actorEmail,
          new Date().toISOString(),
        );

        db.prepare('UPDATE cards SET cluster_id = ? WHERE id = ?').run(clusterId, targetCard.id);
      }

      db.prepare('UPDATE cards SET column_id = ?, cluster_id = ? WHERE id = ?').run(
        targetCard.column_id,
        clusterId,
        card.id,
      );
      db.prepare(
        'UPDATE participantes SET cluster_moves_count = cluster_moves_count + 1 WHERE sala_id = ? AND email = ?',
      ).run(roomId, actorEmail);
      recalculateRoomBossAndXp(roomId, db);
      return;
    }
  }

  const nextClusterId =
    payload.targetClusterId === undefined ? card.cluster_id : payload.targetClusterId;
  const pos = payload.newPosition ?? 0;

  if (nextClusterId && nextClusterId !== card.cluster_id) {
    db.prepare(
      'UPDATE participantes SET cluster_moves_count = cluster_moves_count + 1 WHERE sala_id = ? AND email = ?',
    ).run(roomId, actorEmail);
  }

  db.prepare(
    'UPDATE cards SET column_id = ?, cluster_id = ?, position = ? WHERE id = ? AND sala_id = ?',
  ).run(payload.targetColumnId, nextClusterId ?? null, pos, card.id, roomId);

  recalculateRoomBossAndXp(roomId, db);
}

export function renameCluster(
  roomId: string,
  clusterId: string,
  title: string,
  db: DatabaseSync = getDb(),
): void {
  const clean = title.trim().slice(0, 80);
  if (!clean) return;
  db.prepare('UPDATE clusters SET title = ? WHERE id = ? AND sala_id = ?').run(
    clean,
    clusterId,
    roomId,
  );
}

export function ungroupCard(
  roomId: string,
  cardId: string,
  db: DatabaseSync = getDb(),
): void {
  const card = db
    .prepare('SELECT cluster_id FROM cards WHERE id = ? AND sala_id = ?')
    .get(cardId, roomId) as { cluster_id: string | null } | undefined;
  if (!card?.cluster_id) return;

  const clusterId = card.cluster_id;
  db.prepare('UPDATE cards SET cluster_id = NULL WHERE id = ? AND sala_id = ?').run(cardId, roomId);

  const remaining = (
    db.prepare('SELECT COUNT(*) as c FROM cards WHERE cluster_id = ?').get(clusterId) as { c: number }
  ).c;
  if (remaining <= 1) {
    db.prepare('UPDATE cards SET cluster_id = NULL WHERE cluster_id = ?').run(clusterId);
    db.prepare('DELETE FROM clusters WHERE id = ?').run(clusterId);
  }
}

export function toggleVote(
  roomId: string,
  voterEmail: string,
  cardId: string,
  db: DatabaseSync = getDb(),
): { voted: boolean } {
  const room = getRoomRow(roomId, db);
  if (!room) throw new Error('Sala não encontrada.');

  const existing = db
    .prepare('SELECT id FROM votos WHERE sala_id = ? AND card_id = ? AND participante_email = ?')
    .get(roomId, cardId, voterEmail) as { id: string } | undefined;

  if (existing) {
    db.prepare('DELETE FROM votos WHERE id = ?').run(existing.id);
    recalculateRoomBossAndXp(roomId, db);
    return { voted: false };
  }

  const usedVotes = (
    db
      .prepare('SELECT COUNT(*) as c FROM votos WHERE sala_id = ? AND participante_email = ?')
      .get(roomId, voterEmail) as { c: number }
  ).c;

  if (usedVotes >= room.max_votes_per_user) {
    throw new Error(`Limite de ${room.max_votes_per_user} votos atingido.`);
  }

  db.prepare(
    'INSERT INTO votos (id, sala_id, card_id, participante_email, created_at) VALUES (?, ?, ?, ?, ?)',
  ).run(
    `vote-${crypto.randomBytes(5).toString('hex')}`,
    roomId,
    cardId,
    voterEmail,
    new Date().toISOString(),
  );

  recalculateRoomBossAndXp(roomId, db);
  return { voted: true };
}

export function createActionItem(
  roomId: string,
  creatorEmail: string,
  payload: {
    title: string;
    acceptanceCriteria: string;
    dueDate: string;
    assignees: string[];
    linkedCardId?: string | null;
  },
  db: DatabaseSync = getDb(),
): string {
  const cleanTitle = payload.title.trim().slice(0, 200);
  if (!cleanTitle) {
    throw new Error('Título da ação é obrigatório.');
  }

  const id = `act-${crypto.randomBytes(4).toString('hex')}`;
  const cleanAssignees = Array.from(
    new Set(payload.assignees.map((e) => e.trim().toLowerCase()).filter(Boolean)),
  );

  db.prepare(
    `INSERT INTO plano_acao (id, sala_id, linked_card_id, title, acceptance_criteria, due_date, assignees_json, completed, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
  ).run(
    id,
    roomId,
    payload.linkedCardId ?? null,
    cleanTitle,
    payload.acceptanceCriteria.trim().slice(0, 400),
    payload.dueDate.trim().slice(0, 32),
    JSON.stringify(cleanAssignees),
    creatorEmail,
    new Date().toISOString(),
  );

  recalculateRoomBossAndXp(roomId, db);
  return id;
}

export function toggleActionCompleted(
  roomId: string,
  actionId: string,
  db: DatabaseSync = getDb(),
): boolean {
  const row = db
    .prepare('SELECT completed FROM plano_acao WHERE id = ? AND sala_id = ?')
    .get(actionId, roomId) as { completed: number } | undefined;
  if (!row) throw new Error('Ação não encontrada.');

  const next = row.completed ? 0 : 1;
  db.prepare('UPDATE plano_acao SET completed = ? WHERE id = ? AND sala_id = ?').run(
    next,
    actionId,
    roomId,
  );
  return Boolean(next);
}
