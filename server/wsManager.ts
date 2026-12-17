import crypto from 'node:crypto';
import type { Server as HttpServer } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import {
  addKudos,
  createActionItem,
  createCard,
  deleteCard,
  moveOrClusterCard,
  renameCluster,
  submitCheckin,
  toggleActionCompleted,
  toggleVote,
  ungroupCard,
} from './services/boardService.ts';
import {
  closeRoom,
  controlExecutionTimer,
  controlTopicTimer,
  evaluateStageBudgetAlerts,
  evaluateTimerAlerts,
  buildRoomSnapshotBase,
  deriveRoomSnapshotForViewer,
  getRoomRow,
  joinOrUpdateParticipant,
  setParticipantConnection,
  setParticipantStatus,
  setRoomStage,
  submitRotiVote,
  updateAlertConfig,
} from './services/roomService.ts';
import type { ParticipantStatus, StageNumber, UserProfile } from '../src/shared/retroTypes.ts';
import { canAccessSquad } from './services/identityService.ts';

interface ConnectedClient {
  ws: WebSocket;
  roomId: string;
  user: UserProfile;
}

const roomClients = new Map<string, Set<ConnectedClient>>();
const websocketTickets = new Map<
  string,
  { roomId: string; user: UserProfile; userId?: string; organizationId?: string; expiresAt: number }
>();
const WS_TICKET_TTL_MS = 30_000;

export async function issueWebSocketTicket(
  roomId: string,
  user: UserProfile,
  organizationId?: string,
  userId?: string,
  db?: string,
): Promise<string | null> {
  const room = await getRoomRow(roomId, db);
  if (!room) return null;
  if (organizationId && room.organization_id !== organizationId) return null;
  // Sem vínculo ativo com a squad da sala (e sem ser owner/admin),
  // não há participação em tempo real — mesmo dentro da organização.
  if (userId && room.organization_id && room.squad_id) {
    const allowed = await canAccessSquad(userId, room.organization_id, room.squad_id, db);
    if (!allowed) return null;
  }

  const now = Date.now();
  for (const [ticket, record] of websocketTickets) {
    if (record.expiresAt <= now) websocketTickets.delete(ticket);
  }
  if (websocketTickets.size >= 5000) {
    throw new Error('Muitas conexões pendentes. Tente novamente em alguns instantes.');
  }

  const ticket = crypto.randomBytes(32).toString('base64url');
  websocketTickets.set(ticket, { roomId, user, userId, organizationId, expiresAt: now + WS_TICKET_TTL_MS });
  return ticket;
}

async function consumeWebSocketTicket(
  ticket: string,
): Promise<{ roomId: string; user: UserProfile; userId?: string; organizationId?: string } | null> {
  const record = websocketTickets.get(ticket);
  websocketTickets.delete(ticket);
  if (!record || record.expiresAt <= Date.now()) return null;
  const room = await getRoomRow(record.roomId);
  if (!room) return null;
  if (record.organizationId && room.organization_id !== record.organizationId) return null;
  return {
    roomId: record.roomId,
    user: record.user,
    userId: record.userId,
    organizationId: record.organizationId,
  };
}

/** Janela de coalescência de rajadas (Fase 5): mutações quase simultâneas viram uma única distribuição. */
const ROOM_BROADCAST_COALESCE_MS = 100;

interface RoomBroadcastState {
  revision: number;
  dirty: boolean;
  flushing: boolean;
  timer: ReturnType<typeof setTimeout> | null;
}

const roomBroadcastStates = new Map<string, RoomBroadcastState>();

function broadcastStateFor(roomId: string): RoomBroadcastState {
  let state = roomBroadcastStates.get(roomId);
  if (!state) {
    state = { revision: 0, dirty: false, flushing: false, timer: null };
    roomBroadcastStates.set(roomId, state);
  }
  return state;
}

/**
 * Agenda a distribuição do snapshot da sala ao fim da janela de coalescência.
 * Chamadas repetidas dentro da janela não empilham montagens: o flush monta
 * os dados uma única vez e deriva a visão de cada espectador em memória.
 */
export function scheduleRoomBroadcast(roomId: string): void {
  const state = broadcastStateFor(roomId);
  state.dirty = true;
  if (state.timer || state.flushing) return;
  state.timer = setTimeout(() => {
    state.timer = null;
    void flushRoomBroadcast(roomId);
  }, ROOM_BROADCAST_COALESCE_MS);
  state.timer.unref?.();
}

async function flushRoomBroadcast(roomId: string): Promise<void> {
  const state = broadcastStateFor(roomId);
  if (state.flushing) {
    state.dirty = true;
    return;
  }
  state.flushing = true;
  try {
    state.dirty = false;
    const clients = roomClients.get(roomId);
    if (!clients || clients.size === 0) return;
    const base = await buildRoomSnapshotBase(roomId);
    if (!base) return;
    const revision = ++state.revision;
    for (const client of clients) {
      if (client.ws.readyState !== WebSocket.OPEN) continue;
      const snapshot = deriveRoomSnapshotForViewer(base, client.user.email);
      snapshot.revision = revision;
      client.ws.send(JSON.stringify({ type: 'room:state', payload: snapshot }));
    }
  } catch (err) {
    console.error(`[ws] falha ao distribuir snapshot da sala ${roomId}:`, err);
  } finally {
    state.flushing = false;
    if (state.dirty) {
      scheduleRoomBroadcast(roomId);
    }
  }
}

/**
 * Compatibilidade para chamadores HTTP/timer: agenda a distribuição
 * coalescida do snapshot em vez de montar um snapshot por cliente.
 */
export async function broadcastRoomSnapshot(roomId: string): Promise<void> {
  scheduleRoomBroadcast(roomId);
}

export function broadcastRoomEvent(roomId: string, type: string, payload: unknown): void {
  const clients = roomClients.get(roomId);
  if (!clients || clients.size === 0) return;
  const serialized = JSON.stringify({ type, payload });
  for (const client of clients) {
    if (client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(serialized);
    }
  }
}

/** Notifies all connected participants that the retrospective has been closed. */
export function broadcastRoomClosure(roomId: string, closedAt: string): void {
  broadcastRoomEvent(roomId, 'room:closed', { roomId, closedAt });
}

/** How often the server evaluates timer thresholds. */
const TIMER_ALERT_INTERVAL_MS = 2000;

/**
 * Runs one alert evaluation pass, broadcasting each alert to its room. Exposed
 * for tests and for the periodic loop below.
 */
export async function runTimerAlertPass(): Promise<void> {
  let alerts;
  let stageAlerts;
  try {
    alerts = await evaluateTimerAlerts();
    stageAlerts = await evaluateStageBudgetAlerts();
  } catch {
    return;
  }
  for (const alert of alerts) {
    broadcastRoomEvent(alert.roomId, 'timer:alert', alert);
    // Keep clients' displayed time authoritative alongside the alert.
    scheduleRoomBroadcast(alert.roomId);
  }
  for (const alert of stageAlerts) {
    broadcastRoomEvent(alert.roomId, 'stage:budget-alert', alert);
    scheduleRoomBroadcast(alert.roomId);
  }
}

function hasOtherConnectionForUser(roomId: string, email: string, exclude: ConnectedClient): boolean {
  const clients = roomClients.get(roomId);
  if (!clients) return false;
  for (const c of clients) {
    if (c !== exclude && c.user.email === email && c.ws.readyState === WebSocket.OPEN) {
      return true;
    }
  }
  return false;
}

export function initWebSocketServer(httpServer: HttpServer): void {
  const wss = new WebSocketServer({ noServer: true });

  // Server-authoritative timer alerts: a single coarse tick drives every room.
  const alertTimer = setInterval(() => { void runTimerAlertPass().catch(() => undefined); }, TIMER_ALERT_INTERVAL_MS);
  alertTimer.unref?.();
  httpServer.on('close', () => clearInterval(alertTimer));

  httpServer.on('upgrade', async (req, socket, head) => {
    const reqUrl = new URL(req.url || '/', 'http://localhost');
    if (reqUrl.pathname !== '/ws') {
      return;
    }

    const ticket = reqUrl.searchParams.get('ticket') || '';
    const ctx = await consumeWebSocketTicket(ticket);
    if (!ctx) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
      return;
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req, ctx);
    });
  });

  wss.on('connection', async (ws: WebSocket, _req: unknown, ctx: { user: UserProfile; roomId: string; userId?: string; organizationId?: string }) => {
    const { user, roomId } = ctx;
    const client: ConnectedClient = { ws, roomId, user };

    if (!roomClients.has(roomId)) {
      roomClients.set(roomId, new Set());
    }
    roomClients.get(roomId)!.add(client);

    await joinOrUpdateParticipant(roomId, user, true, undefined, ctx.userId);
    scheduleRoomBroadcast(roomId);

    ws.on('message', async (raw) => {
      try {
        const msg = JSON.parse(String(raw)) as { type: string; payload?: Record<string, unknown> };
        const p = msg.payload ?? {};

        switch (msg.type) {
          case 'presence:status': {
            const st = String(p.status || 'idle') as ParticipantStatus;
            if (st === 'idle' || st === 'typing' || st === 'ready') {
              const changed = await setParticipantStatus(roomId, user.email, st);
              if (changed) {
                broadcastRoomEvent(roomId, 'presence:updated', { email: user.email, status: st });
              }
            }
            break;
          }
          case 'checkin:submit': {
            await submitCheckin(
              roomId,
              user.email,
              Number(p.battery ?? 80),
              String(p.commitMessage ?? ''),
            );
            scheduleRoomBroadcast(roomId);
            break;
          }
          case 'kudos:send': {
            await addKudos(
              roomId,
              user,
              String(p.toEmail ?? ''),
              String(p.badge ?? 'PR Aprovado com Louvor'),
              String(p.message ?? ''),
            );
            scheduleRoomBroadcast(roomId);
            broadcastRoomEvent(roomId, 'kudos:added', { from: user.name, toEmail: p.toEmail });
            break;
          }
          case 'card:create': {
            await createCard(roomId, user, String(p.columnId ?? ''), String(p.content ?? ''), undefined, ctx.userId);
            await setParticipantStatus(roomId, user.email, 'idle');
            scheduleRoomBroadcast(roomId);
            break;
          }
          case 'card:delete': {
            await deleteCard(roomId, user.email, String(p.cardId ?? ''));
            scheduleRoomBroadcast(roomId);
            break;
          }
          case 'card:move': {
            await moveOrClusterCard(roomId, user.email, {
              cardId: String(p.cardId ?? ''),
              targetColumnId: String(p.targetColumnId ?? ''),
              targetClusterId:
                p.targetClusterId === undefined ? undefined : (p.targetClusterId as string | null),
              mergeWithCardId:
                typeof p.mergeWithCardId === 'string' ? p.mergeWithCardId : null,
              newPosition: typeof p.newPosition === 'number' ? p.newPosition : 0,
            });
            scheduleRoomBroadcast(roomId);
            break;
          }
          case 'card:ungroup': {
            await ungroupCard(roomId, String(p.cardId ?? ''));
            scheduleRoomBroadcast(roomId);
            break;
          }
          case 'cluster:rename': {
            await renameCluster(roomId, String(p.clusterId ?? ''), String(p.title ?? ''));
            scheduleRoomBroadcast(roomId);
            break;
          }
          case 'vote:toggle': {
            const targetType = p.targetType === 'cluster' ? 'cluster' : 'card';
            const targetId = String(p.targetId ?? p.cardId ?? '');
            await toggleVote(roomId, user.email, targetType, targetId);
            scheduleRoomBroadcast(roomId);
            break;
          }
          case 'stage:set': {
            const stage = Number(p.stage ?? 1) as StageNumber;
            const prevBoss = (await getRoomRow(roomId))?.boss_defeated;
            const updated = await setRoomStage(roomId, user.email, stage);
            scheduleRoomBroadcast(roomId);
            if (!prevBoss && updated.bossDefeated) {
              broadcastRoomEvent(roomId, 'boss:defeated', { roomId });
            }
            break;
          }
          case 'timer:control': {
            const action = String(p.action ?? 'pause') as 'start' | 'pause' | 'reset' | 'extend';
            await controlExecutionTimer(roomId, user.email, action, undefined, Number(p.extendBySec ?? 300));
            scheduleRoomBroadcast(roomId);
            break;
          }
          case 'topic_timer:control': {
            const action = String(p.action ?? 'pause') as
              | 'start'
              | 'pause'
              | 'reset'
              | 'select_topic'
              | 'shorten';
            await controlTopicTimer(roomId, user.email, action, {
              cardId: typeof p.cardId === 'string' ? p.cardId : null,
              clusterId: typeof p.clusterId === 'string' ? p.clusterId : null,
              title: typeof p.title === 'string' ? p.title : null,
              durationSec: typeof p.durationSec === 'number' ? p.durationSec : 480,
            });
            scheduleRoomBroadcast(roomId);
            break;
          }
          case 'action:create': {
            const assignees = Array.isArray(p.assignees)
              ? p.assignees.filter((x): x is string => typeof x === 'string')
              : [];
            await createActionItem(roomId, user.email, {
              title: String(p.title ?? ''),
              acceptanceCriteria: String(p.acceptanceCriteria ?? ''),
              dueDate: String(p.dueDate ?? ''),
              assignees,
              linkedCardId: typeof p.linkedCardId === 'string' ? p.linkedCardId : null,
              linkedClusterId: typeof p.linkedClusterId === 'string' ? p.linkedClusterId : null,
            });
            scheduleRoomBroadcast(roomId);
            break;
          }
          case 'action:toggle': {
            await toggleActionCompleted(roomId, String(p.actionId ?? ''));
            scheduleRoomBroadcast(roomId);
            break;
          }
          case 'roti:submit': {
            const prevBoss = (await getRoomRow(roomId))?.boss_defeated;
            await submitRotiVote(
              roomId,
              user.email,
              Number(p.score ?? 5),
              String(p.comment ?? ''),
            );
            scheduleRoomBroadcast(roomId);
            const nowBoss = (await getRoomRow(roomId))?.boss_defeated;
            if (!prevBoss && nowBoss) {
              broadcastRoomEvent(roomId, 'boss:defeated', { roomId });
            }
            break;
          }
          case 'room:close': {
            const { closedAt } = await closeRoom(roomId, user.email);
            scheduleRoomBroadcast(roomId);
            broadcastRoomClosure(roomId, closedAt);
            break;
          }
          case 'alert:config': {
            await updateAlertConfig(roomId, user.email, {
              soundEnabled: typeof p.soundEnabled === 'boolean' ? p.soundEnabled : undefined,
              stageBudgetAlertsEnabled:
                typeof p.stageBudgetAlertsEnabled === 'boolean' ? p.stageBudgetAlertsEnabled : undefined,
              thresholds: p.thresholds as { warningSec?: number; urgencySec?: number } | undefined,
            });
            scheduleRoomBroadcast(roomId);
            break;
          }
          case 'ping': {
            ws.send(JSON.stringify({ type: 'pong', payload: { ts: Date.now() } }));
            break;
          }
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Erro ao processar evento.';
        ws.send(JSON.stringify({ type: 'error', payload: { message } }));
      }
    });

    ws.on('close', async () => {
      const set = roomClients.get(roomId);
      if (set) {
        set.delete(client);
        if (!hasOtherConnectionForUser(roomId, user.email, client)) {
          await setParticipantConnection(roomId, user.email, false);
        }
        if (set.size === 0) {
          roomClients.delete(roomId);
        } else {
          scheduleRoomBroadcast(roomId);
        }
      }
    });
  });
}
