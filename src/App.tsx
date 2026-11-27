import { useCallback, useEffect, useRef, useState } from 'react';
import confetti from 'canvas-confetti';
import { ActionStage } from './components/ActionStage';
import { AuthScreen } from './components/AuthScreen';
import { BoardStage } from './components/BoardStage';
import { HeaderBar } from './components/HeaderBar';
import { LobbyStage } from './components/LobbyStage';
import { RoomBrowser } from './components/RoomBrowser';
import { StageStepper } from './components/StageStepper';
import { SummaryStage } from './components/SummaryStage';
import { VotingStage } from './components/VotingStage';
import { useRetroSocket } from './hooks/useRetroSocket';
import { RETRO_THEMES } from './shared/retroThemes';
import type { StageNumber, UserProfile } from './shared/retroTypes';
import { retroAudio } from './utils/soundEffects';

interface ToastMessage {
  id: number;
  text: string;
  tone: 'info' | 'success' | 'error';
}

export default function App() {
  const [darkMode, setDarkMode] = useState(true);
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [activeRoomId, setActiveRoomId] = useState<string | null>(null);
  const [pendingRoomId, setPendingRoomId] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    return new URLSearchParams(window.location.search).get('room');
  });
  const [muted, setMuted] = useState(false);
  const [lofiPlaying, setLofiPlaying] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [bossHitPulse, setBossHitPulse] = useState(false);
  const prevBossHpRef = useRef<number | null>(null);
  const celebratedRef = useRef<string | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [darkMode]);

  const pushToast = useCallback((text: string, tone: 'info' | 'success' | 'error' = 'info') => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev.slice(-3), { id, text, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3400);
  }, []);

  // Support Google OAuth callback (?code=...) and ?autostart=1 test entry
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('code');
    if (code) {
      const state = params.get('state') || '';
      const expectedState = window.sessionStorage.getItem('google_oauth_state');
      window.sessionStorage.removeItem('google_oauth_state');
      const callbackUrl = new URL(window.location.href);
      callbackUrl.searchParams.delete('code');
      callbackUrl.searchParams.delete('state');
      callbackUrl.searchParams.delete('scope');
      callbackUrl.searchParams.delete('authuser');
      callbackUrl.searchParams.delete('prompt');
      window.history.replaceState({}, '', `${callbackUrl.pathname}${callbackUrl.search}${callbackUrl.hash}`);

      if (!state || !expectedState || state !== expectedState) {
        pushToast('Estado OAuth inválido ou expirado. Inicie o login novamente.', 'error');
        return;
      }

      void fetch('/api/auth/google/callback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code,
          state,
          redirectUri: `${window.location.origin}/auth/callback`,
        }),
      })
        .then((r) => r.json())
        .then((data: { token?: string; user?: UserProfile; error?: string }) => {
          if (data.token && data.user) {
            setToken(data.token);
            setUser(data.user);
            window.history.replaceState({}, '', '/');
          } else if (data.error) {
            pushToast(data.error, 'error');
          }
        })
        .catch(() => pushToast('Não foi possível concluir a autenticação Google.', 'error'));
      return;
    }

    if (params.get('autostart') === '1' && !token) {
      void fetch('/api/auth/config')
        .then((r) => r.json())
        .then((cfg: { allowedDomain?: string }) => {
          const primaryDomain = (cfg.allowedDomain?.split(',')[0] || 'suaempresa.com.br').trim();
          return fetch('/api/auth/mock-login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              email: `techlead@${primaryDomain}`,
              name: 'Clara Mendes',
              avatar: 'rocket',
            }),
          });
        })
        .then((r) => r.json())
        .then(async (authData: { token?: string; user?: UserProfile }) => {
          if (!authData.token || !authData.user) return;
          setToken(authData.token);
          setUser(authData.user);
          const roomRes = await fetch('/api/rooms', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${authData.token}`,
            },
            body: JSON.stringify({
              name: 'Sprint 42 — Core & Observabilidade',
              theme: 'deploy',
              previousRoomId: 'sprint-41-core-api',
              maxVotesPerUser: 3,
            }),
          });
          if (roomRes.ok) {
            const created = (await roomRes.json()) as { room: { id: string } };
            setActiveRoomId(created.room.id);
          }
        })
        .catch(() => {});
    }
  }, [token, pushToast]);

  const triggerVictoryConfetti = useCallback(() => {
    retroAudio.playBossDefeated();
    void confetti({
      particleCount: 90,
      spread: 70,
      origin: { y: 0.6 },
    });
  }, []);

  const { snapshot, connectionState, loading, sendEvent } = useRetroSocket({
    roomId: activeRoomId,
    token,
    onToast: pushToast,
    onBossDefeated: triggerVictoryConfetti,
    onPowerUp: () => retroAudio.playPowerUp(),
  });

  // Trigger hit shake on Boss HP drop and confetti on stage 6 defeat
  useEffect(() => {
    if (!snapshot) return;
    const hp = snapshot.room.bossHp;
    if (prevBossHpRef.current !== null && hp < prevBossHpRef.current) {
      setBossHitPulse(true);
      const t = window.setTimeout(() => setBossHitPulse(false), 380);
      prevBossHpRef.current = hp;
      return () => window.clearTimeout(t);
    }
    prevBossHpRef.current = hp;
  }, [snapshot]);

  useEffect(() => {
    if (!snapshot) return;
    if (snapshot.room.bossDefeated && celebratedRef.current !== snapshot.room.id) {
      celebratedRef.current = snapshot.room.id;
      triggerVictoryConfetti();
    }
  }, [snapshot, triggerVictoryConfetti]);

  const handleToggleMute = () => {
    const next = !muted;
    setMuted(next);
    retroAudio.setMuted(next);
    if (next) setLofiPlaying(false);
  };

  const handleToggleLofi = () => {
    if (muted) {
      setMuted(false);
      retroAudio.setMuted(false);
    }
    const playing = retroAudio.toggleLofi();
    setLofiPlaying(playing);
  };

  const enterRoom = useCallback((roomId: string) => {
    prevBossHpRef.current = null;
    celebratedRef.current = null;
    setActiveRoomId(roomId);
    setPendingRoomId(null);
    const url = new URL(window.location.href);
    url.searchParams.set('room', roomId);
    window.history.replaceState({}, '', url.toString());
  }, []);

  const leaveRoom = useCallback(() => {
    retroAudio.stopLofi();
    setLofiPlaying(false);
    setActiveRoomId(null);
    const url = new URL(window.location.href);
    url.searchParams.delete('room');
    window.history.replaceState({}, '', url.toString());
  }, []);

  const handleShareRoomLink = useCallback(
    (roomId: string) => {
      const shareUrl = `${window.location.origin}/?room=${encodeURIComponent(roomId)}`;
      void navigator.clipboard?.writeText(shareUrl).catch(() => {});
      pushToast('Link de convite copiado! Compartilhe com os participantes.', 'success');
    },
    [pushToast],
  );

  const handleLogout = () => {
    retroAudio.stopLofi();
    setLofiPlaying(false);
    setActiveRoomId(null);
    setToken(null);
    setUser(null);
  };

  return (
    <div className="min-h-screen bg-zinc-50 dark:bg-[#09090B] text-zinc-900 dark:text-zinc-100">
      {/* Toasts */}
      <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm pointer-events-none">
        {toasts.map((t) => (
          <div
            key={t.id}
            role="status"
            className={`pointer-events-auto px-4 py-2.5 rounded-lg border text-xs font-medium shadow-lg backdrop-blur-md ${
              t.tone === 'error'
                ? 'border-rose-500/40 bg-rose-950/90 text-rose-100'
                : t.tone === 'success'
                  ? 'border-emerald-500/40 bg-emerald-950/90 text-emerald-100'
                  : 'border-zinc-700 bg-zinc-900/95 text-zinc-100'
            }`}
          >
            {t.text}
          </div>
        ))}
      </div>

      {!token || !user ? (
        <AuthScreen
          darkMode={darkMode}
          onToggleTheme={() => setDarkMode((d) => !d)}
          onAuthenticated={(nextToken, nextUser) => {
            setToken(nextToken);
            setUser(nextUser);
            if (pendingRoomId) {
              enterRoom(pendingRoomId);
            }
          }}
        />
      ) : !activeRoomId ? (
        <RoomBrowser
          token={token}
          user={user}
          darkMode={darkMode}
          onToggleTheme={() => setDarkMode((d) => !d)}
          onLogout={handleLogout}
          onEnterRoom={enterRoom}
          onShareRoomLink={handleShareRoomLink}
        />
      ) : loading && !snapshot ? (
        <div className="min-h-screen flex items-center justify-center p-8">
          <div className="w-full max-w-4xl space-y-4">
            <div className="h-14 rounded-xl bg-zinc-200 dark:bg-zinc-900 animate-pulse" />
            <div className="h-64 rounded-xl bg-zinc-200 dark:bg-zinc-900 animate-pulse" />
          </div>
        </div>
      ) : snapshot ? (
        <div className="min-h-screen flex flex-col relative">
          <div
            className={`pointer-events-none fixed inset-x-0 top-16 h-96 bg-gradient-to-b ${RETRO_THEMES[snapshot.room.theme].canvasTint}`}
          />
          <HeaderBar
            room={snapshot.room}
            participants={snapshot.participants}
            isFacilitator={snapshot.room.facilitatorEmail === user.email}
            connectionState={connectionState}
            darkMode={darkMode}
            muted={muted}
            lofiPlaying={lofiPlaying}
            bossHitPulse={bossHitPulse}
            onToggleTheme={() => setDarkMode((d) => !d)}
            onToggleMute={handleToggleMute}
            onToggleLofi={handleToggleLofi}
            onControlTimer={(action) => sendEvent('timer:control', { action })}
            onShareRoomLink={handleShareRoomLink}
            onLeaveRoom={leaveRoom}
          />

          <StageStepper
            currentStage={snapshot.room.stage}
            themeId={snapshot.room.theme}
            isFacilitator={snapshot.room.facilitatorEmail === user.email}
            participants={snapshot.participants}
            onSetStage={(stage: StageNumber) => sendEvent('stage:set', { stage })}
          />

          <main className="relative z-10 flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-6">
            {snapshot.room.stage === 1 && (
              <LobbyStage
                room={snapshot.room}
                cardsCount={snapshot.cards.length}
                clustersCount={snapshot.clusters.length}
                actionsCount={snapshot.actions.length}
                currentUser={user}
                participants={snapshot.participants}
                kudos={snapshot.kudos}
                onSubmitCheckin={(battery, commitMessage) =>
                  sendEvent('checkin:submit', { battery, commitMessage })
                }
                onSendKudos={(toEmail, badge, message) =>
                  sendEvent('kudos:send', { toEmail, badge, message })
                }
              />
            )}

            {(snapshot.room.stage === 2 || snapshot.room.stage === 3) && (
              <BoardStage
                stage={snapshot.room.stage}
                themeId={snapshot.room.theme}
                currentUser={user}
                isFacilitator={snapshot.room.facilitatorEmail === user.email}
                cards={snapshot.cards}
                clusters={snapshot.clusters}
                onCreateCard={(columnId, content) =>
                  sendEvent('card:create', { columnId, content })
                }
                onDeleteCard={(cardId) => sendEvent('card:delete', { cardId })}
                onMoveOrClusterCard={(payload) => {
                  if (payload.mergeWithCardId) retroAudio.playCluster();
                  sendEvent('card:move', payload);
                }}
                onRenameCluster={(clusterId, title) =>
                  sendEvent('cluster:rename', { clusterId, title })
                }
                onUngroupCard={(cardId) => sendEvent('card:ungroup', { cardId })}
                onStatusChange={(status) => sendEvent('presence:status', { status })}
              />
            )}

            {snapshot.room.stage === 4 && (
              <VotingStage
                themeId={snapshot.room.theme}
                cards={snapshot.cards}
                clusters={snapshot.clusters}
                remainingVotes={snapshot.remainingVotes}
                maxVotesPerUser={snapshot.room.maxVotesPerUser}
                isFacilitator={snapshot.room.facilitatorEmail === user.email}
                onToggleVote={(cardId) => {
                  retroAudio.playVote();
                  sendEvent('vote:toggle', { cardId });
                }}
                onFinishVoting={() => sendEvent('stage:set', { stage: 5 })}
              />
            )}

            {snapshot.room.stage === 5 && (
              <ActionStage
                room={snapshot.room}
                cards={snapshot.cards}
                participants={snapshot.participants}
                actions={snapshot.actions}
                powerUps={snapshot.powerUps}
                isFacilitator={snapshot.room.facilitatorEmail === user.email}
                onTopicTimerControl={(action, payload) =>
                  sendEvent('topic_timer:control', { action, ...payload })
                }
                onTriggerPowerUp={(powerUpId) =>
                  sendEvent('powerup:trigger', { powerUpId })
                }
                onCreateAction={(payload) => sendEvent('action:create', payload)}
                onToggleAction={(actionId) => sendEvent('action:toggle', { actionId })}
              />
            )}

            {snapshot.room.stage === 6 && (
              <SummaryStage
                snapshot={snapshot}
                currentUser={user}
                onSubmitRoti={(score, comment) =>
                  sendEvent('roti:submit', { score, comment })
                }
              />
            )}
          </main>
        </div>
      ) : null}
    </div>
  );
}
