import { Router } from 'express';
import { type AuthenticatedRequest, requireAuth } from '../auth.ts';
import { toggleActionCompleted } from '../services/boardService.ts';
import { buildRoomReport } from '../services/reportService.ts';
import {
  closeRoom,
  createRoom,
  deleteRoom,
  ensureRoomTimerStartedOnFirstEntry,
  getRoomSnapshot,
  joinOrUpdateParticipant,
  listRooms,
  updateAlertConfig,
} from '../services/roomService.ts';
import { broadcastRoomClosure, broadcastRoomSnapshot } from '../wsManager.ts';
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
  const timerStarted = ensureRoomTimerStartedOnFirstEntry(roomId, req.user!.email);
  const snapshot = getRoomSnapshot(roomId, req.user!.email);
  if (timerStarted) {
    broadcastRoomSnapshot(roomId);
  }
  res.json(snapshot);
});

roomRouter.post('/:roomId/close', (req: AuthenticatedRequest, res) => {
  try {
    const roomId = String(req.params.roomId);
    const { closedAt } = closeRoom(roomId, req.user!.email);
    broadcastRoomSnapshot(roomId);
    broadcastRoomClosure(roomId, closedAt);
    res.json({ closedAt });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro ao encerrar a retrospectiva.';
    const status = /Apenas o facilitador/.test(message) ? 403 : 400;
    res.status(status).json({ error: message });
  }
});

roomRouter.patch('/:roomId/alert-config', (req: AuthenticatedRequest, res) => {
  try {
    const roomId = String(req.params.roomId);
    const body = (req.body ?? {}) as {
      soundEnabled?: boolean;
      stageBudgetAlertsEnabled?: boolean;
      thresholds?: { warningSec?: number; urgencySec?: number };
    };
    const alertConfig = updateAlertConfig(roomId, req.user!.email, body);
    broadcastRoomSnapshot(roomId);
    res.json({ alertConfig });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro ao configurar alertas.';
    const status = /Apenas o facilitador/.test(message) ? 403 : 400;
    res.status(status).json({ error: message });
  }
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
