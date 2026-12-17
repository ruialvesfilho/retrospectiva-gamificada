import { useCallback, useEffect, useRef, useState } from 'react';
import type { RoomSnapshot, StageBudgetAlertPayload, TimerAlertPayload } from '../shared/retroTypes';
import { applyPresenceToSnapshot, shouldApplySnapshotRevision } from '../shared/retroLogic';
import type { ParticipantStatus } from '../shared/retroTypes';

export type SocketConnectionState = 'connecting' | 'connected' | 'reconnecting' | 'disconnected';

interface UseRetroSocketOptions {
  roomId: string | null;
  token: string | null;
  organizationId?: string | null;
  onToast?: (msg: string, tone?: 'info' | 'success' | 'error') => void;
  onBossDefeated?: () => void;
  onRoomClosed?: (closedAt: string) => void;
  onTimerAlert?: (alert: TimerAlertPayload) => void;
  onStageBudgetAlert?: (alert: StageBudgetAlertPayload) => void;
}

export function useRetroSocket({
  roomId,
  token,
  organizationId,
  onToast,
  onBossDefeated,
  onRoomClosed,
  onTimerAlert,
  onStageBudgetAlert,
}: UseRetroSocketOptions) {
  const [snapshot, setSnapshot] = useState<RoomSnapshot | null>(null);
  const [connectionState, setConnectionState] = useState<SocketConnectionState>('disconnected');
  const [loading, setLoading] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const lastRevisionRef = useRef<number | null>(null);
  const lastPresenceSentRef = useRef<string | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const callbacksRef = useRef({ onToast, onBossDefeated, onRoomClosed, onTimerAlert, onStageBudgetAlert });
  callbacksRef.current = { onToast, onBossDefeated, onRoomClosed, onTimerAlert, onStageBudgetAlert };

  const fetchInitialSnapshot = useCallback(async () => {
    if (!roomId || !token) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/rooms/${encodeURIComponent(roomId)}`, {
        headers: {
          Authorization: ['Bearer', token].join(' '),
          ...(organizationId ? { 'x-organization-id': organizationId } : {}),
        },
      });
      if (res.ok) {
        const data = (await res.json()) as RoomSnapshot;
        if (data.revision !== undefined && data.revision !== null) {
          lastRevisionRef.current = data.revision;
        }
        setSnapshot(data);
      }
    } finally {
      setLoading(false);
    }
  }, [roomId, token, organizationId]);

  useEffect(() => {
    if (!roomId || !token) {
      setSnapshot(null);
      setConnectionState('disconnected');
      return;
    }

    lastRevisionRef.current = null;
    lastPresenceSentRef.current = null;
    let cancelled = false;
    let attempt = 0;
    let connect: () => Promise<void>;

    const scheduleReconnect = () => {
      if (cancelled) return;
      setConnectionState('reconnecting');
      attempt += 1;
      const delayMs = Math.min(5000, 600 * attempt);
      reconnectTimerRef.current = window.setTimeout(() => {
        void connect();
      }, delayMs);
    };

    connect = async () => {
      if (cancelled) return;
      setConnectionState(attempt === 0 ? 'connecting' : 'reconnecting');

      try {
        const ticketResponse = await fetch('/api/auth/ws-ticket', {
          method: 'POST',
          headers: {
            Authorization: ['Bearer', token].join(' '),
            'Content-Type': 'application/json',
            ...(organizationId ? { 'x-organization-id': organizationId } : {}),
          },
          body: JSON.stringify({ roomId }),
        });
        if (!ticketResponse.ok) {
          throw new Error(`Não foi possível autenticar o WebSocket (HTTP ${ticketResponse.status}).`);
        }
        const { ticket } = (await ticketResponse.json()) as { ticket: string };
        if (cancelled) return;

        const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const wsUrl = `${proto}//${window.location.host}/ws?ticket=${encodeURIComponent(ticket)}`;
        const ws = new WebSocket(wsUrl);
        wsRef.current = ws;

        ws.onopen = () => {
          attempt = 0;
          setConnectionState('connected');
        };

        ws.onmessage = (event) => {
          try {
            const msg = JSON.parse(String(event.data)) as { type: string; payload: unknown };
            if (msg.type === 'room:state') {
              const incoming = msg.payload as RoomSnapshot;
              if (shouldApplySnapshotRevision(lastRevisionRef.current, incoming.revision)) {
                if (incoming.revision !== undefined && incoming.revision !== null) {
                  lastRevisionRef.current = incoming.revision;
                }
                setSnapshot(incoming);
              }
            } else if (msg.type === 'presence:updated') {
              const presence = msg.payload as { email: string; status: ParticipantStatus };
              setSnapshot((prev) =>
                prev ? applyPresenceToSnapshot(prev, presence.email, presence.status) : prev,
              );
            } else if (msg.type === 'kudos:added') {
              const p = msg.payload as { from: string };
              callbacksRef.current.onToast?.(`Kudos enviado por ${p.from}!`, 'success');
            } else if (msg.type === 'boss:defeated') {
              callbacksRef.current.onBossDefeated?.();
            } else if (msg.type === 'room:closed') {
              const p = msg.payload as { closedAt: string };
              callbacksRef.current.onRoomClosed?.(p.closedAt);
            } else if (msg.type === 'timer:alert') {
              const p = msg.payload as TimerAlertPayload;
              callbacksRef.current.onTimerAlert?.(p);
            } else if (msg.type === 'stage:budget-alert') {
              const p = msg.payload as StageBudgetAlertPayload;
              callbacksRef.current.onStageBudgetAlert?.(p);
            } else if (msg.type === 'error') {
              const p = msg.payload as { message: string };
              callbacksRef.current.onToast?.(p.message, 'error');
            }
          } catch {
            // Ignore malformed messages from the socket.
          }
        };

        ws.onclose = () => {
          if (cancelled) return;
          scheduleReconnect();
        };
      } catch {
        scheduleReconnect();
      }
    };

    void fetchInitialSnapshot();
    void connect();

    const heartbeat = window.setInterval(() => {
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'ping' }));
      }
    }, 20000);

    return () => {
      cancelled = true;
      window.clearInterval(heartbeat);
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
      }
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [roomId, token, organizationId, fetchInitialSnapshot]);

  const sendEvent = useCallback((type: string, payload: Record<string, unknown> = {}) => {
    // Dedupe na origem: presença só é transmitida na transição de status
    // (o servidor continua sendo a guarda contra status repetido).
    if (type === 'presence:status') {
      const status = String(payload.status ?? '');
      if (status && status === lastPresenceSentRef.current) return;
      if (status) lastPresenceSentRef.current = status;
    }
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type, payload }));
    }
  }, []);

  return {
    snapshot,
    connectionState,
    loading,
    sendEvent,
    refreshSnapshot: fetchInitialSnapshot,
  };
}
