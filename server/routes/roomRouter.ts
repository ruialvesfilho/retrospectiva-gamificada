import { Router, type Response } from 'express';
import { type AuthenticatedRequest, requireAuth } from '../auth.ts';
import { requireOrganizationContext } from '../tenancyContext.ts';
import { toggleActionCompleted } from '../services/boardService.ts';
import { buildRoomReport } from '../services/reportService.ts';
import { canAccessSquad, canCreateRoomInSquad, getSquad, listAccessibleSquadIds, listSquads } from '../services/identityService.ts';
import {
  closeRoom,
  createRoom,
  deleteRoom,
  ensureRoomTimerStartedOnFirstEntry,
  getRoomRowInScope,
  getRoomSnapshot,
  joinOrUpdateParticipant,
  listRooms,
  updateAlertConfig,
} from '../services/roomService.ts';
import { broadcastRoomClosure, broadcastRoomSnapshot } from '../wsManager.ts';
import type { ThemeId } from '../../src/shared/retroTypes.ts';

export const roomRouter = Router();

roomRouter.use(requireAuth);
roomRouter.use(requireOrganizationContext);

/** Sala fora da organização ativa responde como inexistente (isolamento). */
async function assertRoomInScope(
  req: AuthenticatedRequest,
  res: Response,
  roomId: string,
): Promise<boolean> {
  const room = await getRoomRowInScope(roomId, req.organizationId!);
  if (!room) {
    res.status(404).json({ error: 'Sala não encontrada.' });
    return false;
  }
  // Membro sem vínculo com a squad da sala também a vê como inexistente
  // (owner/admin da organização acessam qualquer squad).
  if (room.squad_id && req.userId && !(await canAccessSquad(req.userId, req.organizationId!, room.squad_id))) {
    res.status(404).json({ error: 'Sala não encontrada.' });
    return false;
  }
  return true;
}

roomRouter.get('/', async (req: AuthenticatedRequest, res) => {
  try {
    const squadHeader = req.headers['x-squad-id'];
    const squadId =
      (Array.isArray(squadHeader) ? squadHeader[0] : squadHeader) ||
      (typeof req.query.squadId === 'string' ? req.query.squadId : undefined) ||
      undefined;
    // Escopo por vínculo: quem não é owner/admin só lista salas das
    // squads em que tem vínculo ativo (null = todas as da organização).
    const accessibleSquadIds = await listAccessibleSquadIds(req.userId!, req.organizationId!);
    if (accessibleSquadIds !== null && squadId && !accessibleSquadIds.includes(squadId)) {
      res.json({ rooms: [] });
      return;
    }
    const rooms = await listRooms(undefined, {
      organizationId: req.organizationId!,
      squadId,
      squadIds: !squadId && accessibleSquadIds !== null ? accessibleSquadIds : undefined,
    });
    res.json({ rooms });
  } catch {
    res.status(500).json({ error: 'Não foi possível carregar as retrospectivas.' });
  }
});

roomRouter.post('/', async (req: AuthenticatedRequest, res) => {
  const { name, theme, previousRoomId, maxVotesPerUser, squadId: requestedSquadId } = (req.body ?? {}) as {
    name?: string;
    theme?: ThemeId;
    previousRoomId?: string | null;
    maxVotesPerUser?: number;
    squadId?: string;
  };

  if (!name || !name.trim()) {
    res.status(400).json({ error: 'Dê um nome para a retrospectiva.' });
    return;
  }

  try {
    // Criação exige ser lead da squad com ficha de pessoa ativa vinculada ao
    // login (owner/admin mantêm o poder em qualquer squad). Participar de
    // salas segue dependendo apenas do vínculo ativo em squad_members.
    let squadId = requestedSquadId ? String(requestedSquadId) : undefined;
    if (squadId) {
      const squad = await getSquad(req.organizationId!, squadId);
      if (!squad || squad.status === 'archived') {
        res.status(400).json({ error: 'Squad não encontrada.' });
        return;
      }
      if (!(await canCreateRoomInSquad(req.userId!, req.organizationId!, squadId))) {
        res.status(403).json({ error: 'Apenas líderes com cadastro de pessoa vinculado ao login podem criar retrospectivas nesta squad.' });
        return;
      }
    } else {
      const squads = await listSquads(req.organizationId!, req.userId!);
      squadId = squads.find((squad) => squad.can_create_room)?.id;
      if (!squadId) {
        const hasAnyLink = squads.some((squad) => squad.my_role);
        res.status(403).json({
          error: hasAnyLink
            ? 'Você pode participar das retrospectivas das suas squads, mas criar salas exige liderança com cadastro de pessoa vinculado ao login.'
            : 'Você ainda não pertence a nenhuma squad desta organização.',
        });
        return;
      }
    }

    const room = await createRoom({
      name: name.trim(),
      theme: theme || 'deploy',
      previousRoomId: previousRoomId || null,
      maxVotesPerUser: maxVotesPerUser || 3,
      facilitator: req.user!,
      organizationId: req.organizationId!,
      squadId,
      facilitatorUserId: req.userId,
    });

    res.status(201).json({ room });
  } catch {
    res.status(500).json({ error: 'Não foi possível criar a retrospectiva.' });
  }
});

roomRouter.delete('/:roomId', async (req: AuthenticatedRequest, res) => {
  const roomId = String(req.params.roomId);
  if (!(await assertRoomInScope(req, res, roomId))) return;
  try {
    const result = await deleteRoom(roomId, req.user!.email);

    if (result === 'not_found') {
      res.status(404).json({ error: 'Sala não encontrada.' });
      return;
    }
    if (result === 'forbidden') {
      res.status(403).json({ error: 'Apenas o facilitador pode excluir esta sala.' });
      return;
    }

    res.status(204).end();
  } catch {
    res.status(500).json({ error: 'Não foi possível excluir a retrospectiva.' });
  }
});

roomRouter.get('/:roomId', async (req: AuthenticatedRequest, res) => {
  const roomId = String(req.params.roomId);
  if (!(await assertRoomInScope(req, res, roomId))) return;
  try {
    const existing = await getRoomSnapshot(roomId, req.user!.email);
    if (!existing) {
      res.status(404).json({ error: 'Sala não encontrada.' });
      return;
    }

    await joinOrUpdateParticipant(roomId, req.user!, false, undefined, req.userId);
    const timerStarted = await ensureRoomTimerStartedOnFirstEntry(roomId, req.user!.email);
    const snapshot = await getRoomSnapshot(roomId, req.user!.email);
    if (timerStarted) {
      await broadcastRoomSnapshot(roomId);
    }
    res.json(snapshot);
  } catch {
    res.status(500).json({ error: 'Não foi possível carregar a retrospectiva.' });
  }
});

roomRouter.post('/:roomId/close', async (req: AuthenticatedRequest, res) => {
  const roomId = String(req.params.roomId);
  if (!(await assertRoomInScope(req, res, roomId))) return;
  try {
    const { closedAt } = await closeRoom(roomId, req.user!.email);
    await broadcastRoomSnapshot(roomId);
    broadcastRoomClosure(roomId, closedAt);
    res.json({ closedAt });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro ao encerrar a retrospectiva.';
    const status = /Apenas o facilitador/.test(message) ? 403 : 400;
    res.status(status).json({ error: message });
  }
});

roomRouter.patch('/:roomId/alert-config', async (req: AuthenticatedRequest, res) => {
  const roomId = String(req.params.roomId);
  if (!(await assertRoomInScope(req, res, roomId))) return;
  try {
    const body = (req.body ?? {}) as {
      soundEnabled?: boolean;
      stageBudgetAlertsEnabled?: boolean;
      thresholds?: { warningSec?: number; urgencySec?: number };
    };
    const alertConfig = await updateAlertConfig(roomId, req.user!.email, body);
    await broadcastRoomSnapshot(roomId);
    res.json({ alertConfig });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro ao configurar alertas.';
    const status = /Apenas o facilitador/.test(message) ? 403 : 400;
    res.status(status).json({ error: message });
  }
});

roomRouter.patch('/:roomId/actions/:actionId', async (req: AuthenticatedRequest, res) => {
  const roomId = String(req.params.roomId);
  if (!(await assertRoomInScope(req, res, roomId))) return;
  try {
    const actionId = String(req.params.actionId);
    const completed = await toggleActionCompleted(roomId, actionId);
    await broadcastRoomSnapshot(roomId);
    res.json({ completed });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro ao atualizar ação.';
    res.status(404).json({ error: message });
  }
});

roomRouter.get('/:roomId/export', async (req: AuthenticatedRequest, res) => {
  const roomId = String(req.params.roomId);
  if (!(await assertRoomInScope(req, res, roomId))) return;
  try {
    const report = await buildRoomReport(roomId, req.user!.email);
    if (!report) {
      res.status(404).json({ error: 'Sala não encontrada.' });
      return;
    }
    res.json(report);
  } catch {
    res.status(500).json({ error: 'Não foi possível exportar a retrospectiva.' });
  }
});
