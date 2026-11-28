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
  getRoomRow,
  getRoomSnapshot,
  joinOrUpdateParticipant,
  setParticipantConnection,
  setParticipantStatus,
  setRoomStage,
  submitRotiVote,
  updateAlertConfig,
} from './services/roomService.ts';
import type { ParticipantStatus, StageNumber, UserProfile } from '../src/shared/retroTypes.ts';

interface ConnectedClient {
  ws: WebSocket;
  roomId: string;
  user: UserProfile;
}

const roomClients = new Map<string, Set<ConnectedClient>>();
const websocketTickets = new Map<
  string,
  { roomId: string; user: UserProfile; expiresAt: number }
>();
const WS_TICKET_TTL_MS = 30_000;

export function issueWebSocketTicket(roomId: string, user: UserProfile): string | null {
  if (!getRoomRow(roomId)) return null;

  const now = Date.now();
  for (const [ticket, record] of websocketTickets) {
    if (record.expiresAt <= now) websocketTickets.delete(ticket);
  }
  if (websocketTickets.size >= 5000) {
    throw new Error('Muitas conexões pendentes. Tente novamente em alguns instantes.');
  }

  const ticket = crypto.randomBytes(32).toString('base64url');
  websocketTickets.set(ticket, { roomId, user, expiresAt: now + WS_TICKET_TTL_MS });
  return ticket;
}

function consumeWebSocketTicket(ticket: string): { roomId: string; user: UserProfile } | null {
  const record = websocketTickets.get(ticket);
  websocketTickets.delete(ticket);
  if (!record || record.expiresAt <= Date.now() || !getRoomRow(record.roomId)) return null;
  return { roomId: record.roomId, user: record.user };
}

export function broadcastRoomSnapshot(roomId: string): void {
  const clients = roomClients.get(roomId);
  if (!clients || clients.size === 0) return;

  for (const client of clients) {
    if (client.ws.readyState !== WebSocket.OPEN) continue;
    const snapshot = getRoomSnapshot(roomId, client.user.email);
    if (!snapshot) continue;
    client.ws.send(JSON.stringify({ type: 'room:state', payload: snapshot }));
  }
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
export function runTimerAlertPass(): void {
  let alerts;
  let stageAlerts;
  try {
    alerts = evaluateTimerAlerts();
    stageAlerts = evaluateStageBudgetAlerts();
  } catch {
    return;
  }
  for (const alert of alerts) {
    broadcastRoomEvent(alert.roomId, 'timer:alert', alert);
    // Keep clients' displayed time authoritative alongside the alert.
    broadcastRoomSnapshot(alert.roomId);
  }
  for (const alert of stageAlerts) {
    broadcastRoomEvent(alert.roomId, 'stage:budget-alert', alert);
    broadcastRoomSnapshot(alert.roomId);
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
  const alertTimer = setInterval(runTimerAlertPass, TIMER_ALERT_INTERVAL_MS);
  alertTimer.unref?.();
  httpServer.on('close', () => clearInterval(alertTimer));

  httpServer.on('upgrade', async (req, socket, head) => {
    const reqUrl = new URL(req.url || '/', 'http://localhost');
    if (reqUrl.pathname !== '/ws') {
      return;
    }

    const ticket = reqUrl.searchParams.get('ticket') || '';
    const ctx = consumeWebSocketTicket(ticket);
    if (!ctx) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
      return;
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req, ctx);
    });
  });

  wss.on('connection', (ws: WebSocket, _req: unknown, ctx: { user: UserProfile; roomId: string }) => {
    const { user, roomId } = ctx;
    const client: ConnectedClient = { ws, roomId, user };

    if (!roomClients.has(roomId)) {
      roomClients.set(roomId, new Set());
    }
    roomClients.get(roomId)!.add(client);

    joinOrUpdateParticipant(roomId, user, true);
    broadcastRoomSnapshot(roomId);

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(String(raw)) as { type: string; payload?: Record<string, unknown> };
        const p = msg.payload ?? {};

        switch (msg.type) {
          case 'presence:status': {
            const st = String(p.status || 'idle') as ParticipantStatus;
            if (st === 'idle' || st === 'typing' || st === 'ready') {
              setParticipantStatus(roomId, user.email, st);
              broadcastRoomSnapshot(roomId);
            }
            break;
          }
          case 'checkin:submit': {
            submitCheckin(
              roomId,
              user.email,
              Number(p.battery ?? 80),
              String(p.commitMessage ?? ''),
            );
            broadcastRoomSnapshot(roomId);
            break;
          }
          case 'kudos:send': {
            addKudos(
              roomId,
              user,
              String(p.toEmail ?? ''),
              String(p.badge ?? 'PR Aprovado com Louvor'),
              String(p.message ?? ''),
            );
            broadcastRoomSnapshot(roomId);
            broadcastRoomEvent(roomId, 'kudos:added', { from: user.name, toEmail: p.toEmail });
            break;
          }
          case 'card:create': {
            createCard(roomId, user, String(p.columnId ?? ''), String(p.content ?? ''));
            setParticipantStatus(roomId, user.email, 'idle');
            broadcastRoomSnapshot(roomId);
            break;
          }
          case 'card:delete': {
            deleteCard(roomId, user.email, String(p.cardId ?? ''));
            broadcastRoomSnapshot(roomId);
            break;
          }
          case 'card:move': {
            moveOrClusterCard(roomId, user.email, {
              cardId: String(p.cardId ?? ''),
              targetColumnId: String(p.targetColumnId ?? ''),
              targetClusterId:
                p.targetClusterId === undefined ? undefined : (p.targetClusterId as string | null),
              mergeWithCardId:
                typeof p.mergeWithCardId === 'string' ? p.mergeWithCardId : null,
              newPosition: typeof p.newPosition === 'number' ? p.newPosition : 0,
            });
            broadcastRoomSnapshot(roomId);
            break;
          }
          case 'card:ungroup': {
            ungroupCard(roomId, String(p.cardId ?? ''));
            broadcastRoomSnapshot(roomId);
            break;
          }
          case 'cluster:rename': {
            renameCluster(roomId, String(p.clusterId ?? ''), String(p.title ?? ''));
            broadcastRoomSnapshot(roomId);
            break;
          }
          case 'vote:toggle': {
            const targetType = p.targetType === 'cluster' ? 'cluster' : 'card';
            const targetId = String(p.targetId ?? p.cardId ?? '');
            toggleVote(roomId, user.email, targetType, targetId);
            broadcastRoomSnapshot(roomId);
            break;
          }
          case 'stage:set': {
            const stage = Number(p.stage ?? 1) as StageNumber;
            const prevBoss = getRoomRow(roomId)?.boss_defeated;
            const updated = setRoomStage(roomId, user.email, stage);
            broadcastRoomSnapshot(roomId);
            if (!prevBoss && updated.bossDefeated) {
              broadcastRoomEvent(roomId, 'boss:defeated', { roomId });
            }
            break;
          }
          case 'timer:control': {
            const action = String(p.action ?? 'pause') as 'start' | 'pause' | 'reset' | 'extend';
            controlExecutionTimer(roomId, user.email, action, undefined, Number(p.extendBySec ?? 300));
            broadcastRoomSnapshot(roomId);
            break;
          }
          case 'topic_timer:control': {
            const action = String(p.action ?? 'pause') as
              | 'start'
              | 'pause'
              | 'reset'
              | 'select_topic'
              | 'shorten';
            controlTopicTimer(roomId, user.email, action, {
              cardId: typeof p.cardId === 'string' ? p.cardId : null,
              clusterId: typeof p.clusterId === 'string' ? p.clusterId : null,
              title: typeof p.title === 'string' ? p.title : null,
              durationSec: typeof p.durationSec === 'number' ? p.durationSec : 480,
            });
            broadcastRoomSnapshot(roomId);
            break;
          }
          case 'action:create': {
            const assignees = Array.isArray(p.assignees)
              ? p.assignees.filter((x): x is string => typeof x === 'string')
              : [];
            createActionItem(roomId, user.email, {
              title: String(p.title ?? ''),
              acceptanceCriteria: String(p.acceptanceCriteria ?? ''),
              dueDate: String(p.dueDate ?? ''),
              assignees,
              linkedCardId: typeof p.linkedCardId === 'string' ? p.linkedCardId : null,
              linkedClusterId: typeof p.linkedClusterId === 'string' ? p.linkedClusterId : null,
            });
            broadcastRoomSnapshot(roomId);
            break;
          }
          case 'action:toggle': {
            toggleActionCompleted(roomId, String(p.actionId ?? ''));
            broadcastRoomSnapshot(roomId);
            break;
          }
          case 'roti:submit': {
            const prevBoss = getRoomRow(roomId)?.boss_defeated;
            submitRotiVote(
              roomId,
              user.email,
              Number(p.score ?? 5),
              String(p.comment ?? ''),
            );
            broadcastRoomSnapshot(roomId);
            const nowBoss = getRoomRow(roomId)?.boss_defeated;
            if (!prevBoss && nowBoss) {
              broadcastRoomEvent(roomId, 'boss:defeated', { roomId });
            }
            break;
          }
          case 'room:close': {
            const { closedAt } = closeRoom(roomId, user.email);
            broadcastRoomSnapshot(roomId);
            broadcastRoomClosure(roomId, closedAt);
            break;
          }
          case 'alert:config': {
            updateAlertConfig(roomId, user.email, {
              soundEnabled: typeof p.soundEnabled === 'boolean' ? p.soundEnabled : undefined,
              stageBudgetAlertsEnabled:
                typeof p.stageBudgetAlertsEnabled === 'boolean' ? p.stageBudgetAlertsEnabled : undefined,
              thresholds: p.thresholds as { warningSec?: number; urgencySec?: number } | undefined,
            });
            broadcastRoomSnapshot(roomId);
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

    ws.on('close', () => {
      const set = roomClients.get(roomId);
      if (set) {
        set.delete(client);
        if (!hasOtherConnectionForUser(roomId, user.email, client)) {
          setParticipantConnection(roomId, user.email, false);
        }
        if (set.size === 0) {
          roomClients.delete(roomId);
        } else {
          broadcastRoomSnapshot(roomId);
        }
      }
    });
  });
}
