import { Router } from 'express';
import { type AuthenticatedRequest, requireAuth } from '../auth.ts';
import { toggleActionCompleted } from '../services/boardService.ts';
import { buildRoomReport } from '../services/reportService.ts';
import {
  createRoom,
  deleteRoom,
  getRoomSnapshot,
  joinOrUpdateParticipant,
  listRooms,
} from '../services/roomService.ts';
import { broadcastRoomSnapshot } from '../wsManager.ts';
import type { ThemeId } from '../../src/shared/retroTypes.ts';

export const roomRouter = Router();

roomRouter.use(requireAuth);

roomRouter.get('/', (_req, res) => {
  res.json({ rooms: listRooms() });
});

roomRouter.post('/', (req: AuthenticatedRequest, res) => {
  const { name, theme, previousRoomId, maxVotesPerUser } = (req.body ?? {}) as {
    name?: string;
    theme?: ThemeId;
    previousRoomId?: string | null;
    maxVotesPerUser?: number;
  };

  if (!name || !name.trim()) {
    res.status(400).json({ error: 'Informe o nome da Sprint / Sala.' });
    return;
  }

  const room = createRoom({
    name: name.trim(),
    theme: theme || 'deploy',
    previousRoomId: previousRoomId || null,
    maxVotesPerUser: maxVotesPerUser || 3,
    facilitator: req.user!,
  });

  res.status(201).json({ room });
});

roomRouter.delete('/:roomId', (req: AuthenticatedRequest, res) => {
  const result = deleteRoom(String(req.params.roomId), req.user!.email);

  if (result === 'not_found') {
    res.status(404).json({ error: 'Sala não encontrada.' });
    return;
  }
  if (result === 'forbidden') {
    res.status(403).json({ error: 'Apenas o facilitador pode excluir esta sala.' });
    return;
  }

  res.status(204).end();
});

roomRouter.get('/:roomId', (req: AuthenticatedRequest, res) => {
  const roomId = String(req.params.roomId);
  const existing = getRoomSnapshot(roomId, req.user!.email);
  if (!existing) {
    res.status(404).json({ error: 'Sala não encontrada.' });
    return;
  }

  joinOrUpdateParticipant(roomId, req.user!, false);
  const snapshot = getRoomSnapshot(roomId, req.user!.email);
  res.json(snapshot);
});

roomRouter.patch('/:roomId/actions/:actionId', (req: AuthenticatedRequest, res) => {
  try {
    const roomId = String(req.params.roomId);
    const actionId = String(req.params.actionId);
    const completed = toggleActionCompleted(roomId, actionId);
    broadcastRoomSnapshot(roomId);
    res.json({ completed });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro ao atualizar ação.';
    res.status(404).json({ error: message });
  }
});

roomRouter.get('/:roomId/export', (req: AuthenticatedRequest, res) => {
  const roomId = String(req.params.roomId);
  const report = buildRoomReport(roomId, req.user!.email);
  if (!report) {
    res.status(404).json({ error: 'Sala não encontrada.' });
    return;
  }
  res.json(report);
});
