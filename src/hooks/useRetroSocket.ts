import { useCallback, useEffect, useRef, useState } from 'react';
import type { PowerUpEvent, RoomSnapshot } from '../shared/retroTypes';

export type SocketConnectionState = 'connecting' | 'connected' | 'reconnecting' | 'disconnected';

interface UseRetroSocketOptions {
  roomId: string | null;
  token: string | null;
  onToast?: (msg: string, tone?: 'info' | 'success' | 'error') => void;
  onBossDefeated?: () => void;
  onPowerUp?: (evt: PowerUpEvent) => void;
}

export function useRetroSocket({
  roomId,
  token,
  onToast,
  onBossDefeated,
  onPowerUp,
}: UseRetroSocketOptions) {
  const [snapshot, setSnapshot] = useState<RoomSnapshot | null>(null);
  const [connectionState, setConnectionState] = useState<SocketConnectionState>('disconnected');
  const [loading, setLoading] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const callbacksRef = useRef({ onToast, onBossDefeated, onPowerUp });
  callbacksRef.current = { onToast, onBossDefeated, onPowerUp };

  const fetchInitialSnapshot = useCallback(async () => {
    if (!roomId || !token) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/rooms/${encodeURIComponent(roomId)}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = (await res.json()) as RoomSnapshot;
        setSnapshot(data);
      }
    } finally {
      setLoading(false);
    }
  }, [roomId, token]);

  useEffect(() => {
    if (!roomId || !token) {
      setSnapshot(null);
      setConnectionState('disconnected');
      return;
    }

    let cancelled = false;
    let attempt = 0;

    void fetchInitialSnapshot();

    const connect = () => {
      if (cancelled) return;
      setConnectionState(attempt === 0 ? 'connecting' : 'reconnecting');

      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${proto}//${window.location.host}/ws?roomId=${encodeURIComponent(roomId)}&token=${encodeURIComponent(token)}`;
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
            setSnapshot(msg.payload as RoomSnapshot);
          } else if (msg.type === 'kudos:added') {
            const p = msg.payload as { from: string };
            callbacksRef.current.onToast?.(`Kudos enviado por ${p.from}!`, 'success');
          } else if (msg.type === 'powerup:triggered') {
            const evt = msg.payload as PowerUpEvent;
            callbacksRef.current.onPowerUp?.(evt);
            callbacksRef.current.onToast?.(`Power-Up ativado: ${evt.name}`, 'info');
          } else if (msg.type === 'boss:defeated') {
            callbacksRef.current.onBossDefeated?.();
          } else if (msg.type === 'error') {
            const p = msg.payload as { message: string };
            callbacksRef.current.onToast?.(p.message, 'error');
          }
        } catch {
          // ignore malformed messages
        }
      };

      ws.onclose = () => {
        if (cancelled) return;
        setConnectionState('reconnecting');
        attempt += 1;
        const delayMs = Math.min(5000, 600 * attempt);
        reconnectTimerRef.current = window.setTimeout(connect, delayMs);
      };
    };

    connect();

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
  }, [roomId, token, fetchInitialSnapshot]);

  const sendEvent = useCallback((type: string, payload: Record<string, unknown> = {}) => {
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
