import crypto from 'node:crypto';
import { getRoomRow, assertRoomOpen, recalculateRoomBossAndXp } from './roomService.ts';
import type { UserProfile } from '../../src/shared/retroTypes.ts';
import { queryAll, queryOne, execute } from '../db/pool.ts';

export async function submitCheckin(
  roomId: string,
  email: string,
  battery: number,
  commitMessage: string,
  db?: string,
): Promise<void> {
  const safeBattery = Math.min(100, Math.max(0, Math.round(battery)));
  const cleanCommit = commitMessage.trim().slice(0, 180);
  await assertRoomOpen(roomId, db);
  await execute(
    `UPDATE participantes
     SET battery = $1, commit_message = $2, status = 'ready'
     WHERE sala_id = $3 AND email = $4`, [safeBattery, cleanCommit, roomId, email], db);
}

export async function addKudos(
  roomId: string,
  fromUser: UserProfile,
  toEmail: string,
  badge: string,
  message: string,
  db?: string,
): Promise<void> {
  const target = (await queryOne<{ name: string; email: string }>('SELECT name, email FROM participantes WHERE sala_id = $1 AND email = $2', [roomId, toEmail], db));

  await assertRoomOpen(roomId, db);
  const toName = target?.name ?? toEmail.split('@')[0];
  await execute(
    `INSERT INTO kudos (id, sala_id, from_email, from_name, to_email, to_name, badge, message, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`, [`kudo-${crypto.randomBytes(4).toString('hex')}`, roomId, fromUser.email, fromUser.name, toEmail, toName, badge.trim() || 'PR Aprovado com Louvor', message.trim().slice(0, 240), new Date().toISOString()], db);
}

export async function createCard(
  roomId: string,
  author: UserProfile,
  columnId: string,
  content: string,
  db?: string,
  authorUserId?: string,
): Promise<string> {
  const trimmed = content.trim().slice(0, 500);
  if (!trimmed) {
    throw new Error('O conteúdo do card não pode ser vazio.');
  }

  await assertRoomOpen(roomId, db);
  const maxPosRow = (await queryOne<{ max_pos: number }>('SELECT COALESCE(MAX(position), -1) as max_pos FROM cards WHERE sala_id = $1 AND column_id = $2', [roomId, columnId], db));

  const id = `card-${crypto.randomBytes(5).toString('hex')}`;
  const resolvedAuthorUserId =
    authorUserId ??
    (await queryOne<{ id: string }>('SELECT id FROM users WHERE email = $1', [author.email], db))?.id ??
    null;
  await execute(
    `INSERT INTO cards (id, sala_id, column_id, cluster_id, content, author_user_id, author_email, author_name, author_avatar, position, created_at)
     VALUES ($1, $2, $3, NULL, $4, $5, $6, $7, $8, $9, $10)`, [id, roomId, columnId, trimmed, resolvedAuthorUserId, author.email, author.name, author.avatar, maxPosRow!.max_pos + 1, new Date().toISOString()], db);

  await recalculateRoomBossAndXp(roomId, db);
  return id;
}

export async function deleteCard(
  roomId: string,
  requesterEmail: string,
  cardId: string,
  db?: string,
): Promise<void> {
  const room = await getRoomRow(roomId, db);
  if (!room) throw new Error('Sala não encontrada.');
  await assertRoomOpen(roomId, db);

  const card = (await queryOne<{ id: string; author_email: string; cluster_id: string | null }>('SELECT id, author_email, cluster_id FROM cards WHERE id = $1 AND sala_id = $2', [cardId, roomId], db));

  if (!card) return;
  if (card.author_email !== requesterEmail && room.facilitator_email !== requesterEmail) {
    throw new Error('Sem permissão para remover este card.');
  }

  await execute('DELETE FROM cards WHERE id = $1 AND sala_id = $2', [cardId, roomId], db);
  const affected: Array<{ type: 'card' | 'cluster'; id: string }> = [{ type: 'card', id: cardId }];
  if (card.cluster_id) affected.push({ type: 'cluster', id: card.cluster_id });
  await invalidateVotesForTargets(roomId, affected, db);
  await recalculateRoomBossAndXp(roomId, db);
}

export async function moveOrClusterCard(
  roomId: string,
  actorEmail: string,
  payload: {
    cardId: string;
    targetColumnId: string;
    targetClusterId?: string | null;
    mergeWithCardId?: string | null;
    newPosition?: number;
  },
  db?: string,
): Promise<void> {
  await assertRoomOpen(roomId, db);
  const card = (await queryOne<{ id: string; column_id: string; cluster_id: string | null }>('SELECT * FROM cards WHERE id = $1 AND sala_id = $2', [payload.cardId, roomId], db));
  if (!card) return;

  const affectedTargets: Array<{ type: 'card' | 'cluster'; id: string }> = [
    { type: 'card', id: card.id },
  ];
  if (card.cluster_id) affectedTargets.push({ type: 'cluster', id: card.cluster_id });

  if (payload.mergeWithCardId && payload.mergeWithCardId !== payload.cardId) {
    const targetCard = (await queryOne<{ id: string; column_id: string; cluster_id: string | null }>('SELECT id, column_id, cluster_id FROM cards WHERE id = $1 AND sala_id = $2', [payload.mergeWithCardId, roomId], db));

    if (targetCard) {
      if (targetCard.cluster_id) {
        affectedTargets.push({ type: 'cluster', id: targetCard.cluster_id });
      } else {
        affectedTargets.push({ type: 'card', id: targetCard.id });
      }
      let clusterId = targetCard.cluster_id;
      if (!clusterId) {
        const countClusters = (
          (await queryOne<{ c: number }>('SELECT COUNT(*) as c FROM clusters WHERE sala_id = $1', [roomId], db))!
        ).c;
        clusterId = `cl-${crypto.randomBytes(4).toString('hex')}`;
        await execute(
          `INSERT INTO clusters (id, sala_id, column_id, title, position, created_by, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`, [clusterId, roomId, targetCard.column_id, `Grupo Temático #${countClusters + 1}`, countClusters, actorEmail, new Date().toISOString()], db);

        await execute('UPDATE cards SET cluster_id = $1 WHERE id = $2', [clusterId, targetCard.id], db);
      }

      await execute('UPDATE cards SET column_id = $1, cluster_id = $2 WHERE id = $3', [targetCard.column_id, clusterId, card.id], db);
      affectedTargets.push({ type: 'cluster', id: clusterId });
      await execute(
        'UPDATE participantes SET cluster_moves_count = cluster_moves_count + 1 WHERE sala_id = $1 AND email = $2', [roomId, actorEmail], db);
      await invalidateVotesForTargets(roomId, affectedTargets, db);
      await recalculateRoomBossAndXp(roomId, db);
      return;
    }
  }

  const nextClusterId =
    payload.targetClusterId === undefined ? card.cluster_id : payload.targetClusterId;
  const pos = payload.newPosition ?? 0;

  if (nextClusterId && nextClusterId !== card.cluster_id) {
    await execute(
      'UPDATE participantes SET cluster_moves_count = cluster_moves_count + 1 WHERE sala_id = $1 AND email = $2', [roomId, actorEmail], db);
  }

  if (nextClusterId) affectedTargets.push({ type: 'cluster', id: nextClusterId });

  await execute(
    'UPDATE cards SET column_id = $1, cluster_id = $2, position = $3 WHERE id = $4 AND sala_id = $5', [payload.targetColumnId, nextClusterId ?? null, pos, card.id, roomId], db);

  await invalidateVotesForTargets(roomId, affectedTargets, db);
  await recalculateRoomBossAndXp(roomId, db);
}

export async function renameCluster(
  roomId: string,
  clusterId: string,
  title: string,
  db?: string,
): Promise<void> {
  const clean = title.trim().slice(0, 80);
  if (!clean) return;
  await assertRoomOpen(roomId, db);
  await execute('UPDATE clusters SET title = $1 WHERE id = $2 AND sala_id = $3', [clean, clusterId, roomId], db);
}

export async function ungroupCard(
  roomId: string,
  cardId: string,
  db?: string,
): Promise<void> {
  const card = (await queryOne<{ cluster_id: string | null }>('SELECT cluster_id FROM cards WHERE id = $1 AND sala_id = $2', [cardId, roomId], db));
  if (!card?.cluster_id) return;

  await assertRoomOpen(roomId, db);
  const clusterId = card.cluster_id;
  await execute('UPDATE cards SET cluster_id = NULL WHERE id = $1 AND sala_id = $2', [cardId, roomId], db);

  const remaining = (
    (await queryOne<{ c: number }>('SELECT COUNT(*) as c FROM cards WHERE cluster_id = $1', [clusterId], db))!
  ).c;
  if (remaining <= 1) {
    await execute('UPDATE cards SET cluster_id = NULL WHERE cluster_id = $1', [clusterId], db);
    await execute('DELETE FROM clusters WHERE id = $1', [clusterId], db);
  }

  // Membership changed: clear votes on the affected group and the ungrouped card.
  await invalidateVotesForTargets(
    roomId,
    [
      { type: 'cluster', id: clusterId },
      { type: 'card', id: cardId },
    ],
    db,
  );
  await recalculateRoomBossAndXp(roomId, db);
}

export async function toggleVote(
  roomId: string,
  voterEmail: string,
  targetType: 'card' | 'cluster',
  targetId: string,
  db?: string,
): Promise<{ voted: boolean }> {
  const room = await getRoomRow(roomId, db);
  if (!room) throw new Error('Sala não encontrada.');
  await assertRoomOpen(roomId, db);

  await validateVoteTarget(roomId, targetType, targetId, db);

  const existing = (await queryOne<{ id: string }>(
      'SELECT id FROM votos WHERE sala_id = $1 AND target_type = $2 AND target_id = $3 AND participante_email = $4', [roomId, targetType, targetId, voterEmail], db));

  if (existing) {
    await execute('DELETE FROM votos WHERE id = $1', [existing.id], db);
    await recalculateRoomBossAndXp(roomId, db);
    return { voted: false };
  }

  const usedVotes = (
    (await queryOne<{ c: number }>('SELECT COUNT(*) as c FROM votos WHERE sala_id = $1 AND participante_email = $2', [roomId, voterEmail], db))!
  ).c;

  if (usedVotes >= room.max_votes_per_user) {
    throw new Error(`Limite de ${room.max_votes_per_user} votos atingido.`);
  }

  await execute(
    'INSERT INTO votos (id, sala_id, target_type, target_id, participante_email, created_at) VALUES ($1, $2, $3, $4, $5, $6)', [`vote-${crypto.randomBytes(5).toString('hex')}`, roomId, targetType, targetId, voterEmail, new Date().toISOString()], db);

  await recalculateRoomBossAndXp(roomId, db);
  return { voted: true };
}

async function validateVoteTarget(
  roomId: string,
  targetType: 'card' | 'cluster',
  targetId: string,
  db: string | undefined,
): Promise<void> {
  if (targetType === 'card') {
    const card = (await queryOne<{ cluster_id: string | null }>('SELECT cluster_id FROM cards WHERE id = $1 AND sala_id = $2', [targetId, roomId], db));
    if (!card) throw new Error('Card não encontrado nesta sala.');
    if (card.cluster_id) {
      throw new Error('Vote no grupo ao qual o card pertence.');
    }
    return;
  }

  const cluster = (await queryOne<{ id: string }>('SELECT id FROM clusters WHERE id = $1 AND sala_id = $2', [targetId, roomId], db));
  if (!cluster) throw new Error('Grupo não encontrado nesta sala.');
}

/**
 * Removes votes for the given targets. Used when group membership changes so only
 * affected group/card votes are cleared while unrelated votes remain intact.
 */
async function invalidateVotesForTargets(
  roomId: string,
  targets: Array<{ type: 'card' | 'cluster'; id: string }>,
  db: string | undefined,
): Promise<void> {
  if (targets.length === 0) return;
  for (const t of targets) {
    await execute('DELETE FROM votos WHERE sala_id = $1 AND target_type = $2 AND target_id = $3', [
      roomId,
      t.type,
      t.id,
    ], db);
  }
}

export async function createActionItem(
  roomId: string,
  creatorEmail: string,
  payload: {
    title: string;
    acceptanceCriteria?: string;
    dueDate: string;
    assignees: string[];
    linkedCardId?: string | null;
    linkedClusterId?: string | null;
  },
  db?: string,
): Promise<string> {
  const cleanTitle = payload.title.trim().slice(0, 200);
  if (!cleanTitle) {
    throw new Error('Título da ação é obrigatório.');
  }

  await assertRoomOpen(roomId, db);
  const id = `act-${crypto.randomBytes(4).toString('hex')}`;
  const cleanAssignees = Array.from(
    new Set(payload.assignees.map((e) => e.trim().toLowerCase()).filter(Boolean)),
  );

  // Resolve topic link: group takes precedence, then card, otherwise sprint-wide.
  const clusterId = payload.linkedClusterId ?? null;
  const cardId = clusterId ? null : (payload.linkedCardId ?? null);

  let topicLabel: string | null = null;
  if (clusterId) {
    const cluster = (await queryOne<{ title: string }>('SELECT title FROM clusters WHERE id = $1 AND sala_id = $2', [clusterId, roomId], db));
    if (!cluster) throw new Error('Grupo vinculado não encontrado nesta sala.');
    topicLabel = cluster.title;
  } else if (cardId) {
    const card = (await queryOne<{ content: string }>('SELECT content FROM cards WHERE id = $1 AND sala_id = $2', [cardId, roomId], db));
    if (!card) throw new Error('Card vinculado não encontrado nesta sala.');
    topicLabel = card.content;
  }

  await execute(
    `INSERT INTO plano_acao (id, sala_id, linked_card_id, linked_cluster_id, topic_label, title, acceptance_criteria, due_date, assignees_json, completed, created_by, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 0, $10, $11)`, [id, roomId, cardId, clusterId, topicLabel, cleanTitle, (payload.acceptanceCriteria ?? '').trim().slice(0, 400), payload.dueDate.trim().slice(0, 32), JSON.stringify(cleanAssignees), creatorEmail, new Date().toISOString()], db);

  await recalculateRoomBossAndXp(roomId, db);
  return id;
}

export async function toggleActionCompleted(
  roomId: string,
  actionId: string,
  db?: string,
): Promise<boolean> {
  const row = (await queryOne<{ completed: number }>('SELECT completed FROM plano_acao WHERE id = $1 AND sala_id = $2', [actionId, roomId], db));
  if (!row) throw new Error('Ação não encontrada.');

  await assertRoomOpen(roomId, db);
  const next = row.completed ? 0 : 1;
  await execute('UPDATE plano_acao SET completed = $1 WHERE id = $2 AND sala_id = $3', [next, actionId, roomId], db);
  return Boolean(next);
}
