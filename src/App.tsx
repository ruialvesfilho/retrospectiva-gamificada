import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import confetti from 'canvas-confetti';
import { ActionStage } from './components/ActionStage';
import { AlertConfigPanel } from './components/AlertConfigPanel';
import { AuthScreen } from './components/AuthScreen';
import { BoardStage } from './components/BoardStage';
import { ClosureOverlay } from './components/ClosureOverlay';
import { HeaderBar } from './components/HeaderBar';
import { LobbyStage } from './components/LobbyStage';
import { RoomBrowser } from './components/RoomBrowser';
import { OrgAdminPanel } from './components/OrgAdminPanel';
import { TeamManagement } from './components/TeamManagement';
import { PersonProfile } from './components/PersonProfile';
import type { PersonSummary } from './components/OrgAdminPanel';
import { Building2, LayoutGrid, Users } from 'lucide-react';
import type { OrgSummary, SquadSummary, TribeSummary } from './components/OrgAdminPanel';
import { StageStepper } from './components/StageStepper';
import { SummaryStage } from './components/SummaryStage';
import { VotingStage } from './components/VotingStage';
import { useRetroSocket } from './hooks/useRetroSocket';
import { computeClosureCountdown } from './shared/retroLogic';
import { RETRO_THEMES, STAGES } from './shared/retroThemes';
import type {
  StageBudgetAlertPayload,
  StageNumber,
  TimerAlertPayload,
  UserProfile,
} from './shared/retroTypes';
import { retroAudio } from './utils/soundEffects';

const ORG_STORAGE_KEY = 'retrolabs.organizationId';

function squadStorageKey(organizationId: string): string {
  return `retrolabs.squadId:${organizationId}`;
}

function userIdFromToken(token: string): string | null {
  try {
    const payloadPart = token.split('.')[1];
    if (!payloadPart) return null;
    const base64 = payloadPart.replace(/-/g, '+').replace(/_/g, '/');
    const payload = JSON.parse(atob(base64)) as { userId?: string };
    return payload.userId ?? null;
  } catch {
    return null;
  }
}

interface ToastMessage {
  id: number;
  text: string;
  tone: 'info' | 'success' | 'error';
}

export default function App() {
  const [darkMode, setDarkMode] = useState(true);
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [organizations, setOrganizations] = useState<OrgSummary[]>([]);
  const [organizationId, setOrganizationId] = useState<string | null>(null);
  const [squads, setSquads] = useState<SquadSummary[]>([]);
  const [tribes, setTribes] = useState<TribeSummary[]>([]);
  const [squadId, setSquadId] = useState<string | null>(null);
  const [contextVersion, setContextVersion] = useState(0);
  const [mainView, setMainView] = useState<'retrospectives' | 'organization' | 'teams'>('retrospectives');
  const [viewingPerson, setViewingPerson] = useState<{ person: PersonSummary; squadName: string } | null>(null);
  const [inviteToken, setInviteToken] = useState<string | null>(() =>
    typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('invite'),
  );
  const [activeRoomId, setActiveRoomId] = useState<string | null>(null);
  const [pendingRoomId, setPendingRoomId] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    return new URLSearchParams(window.location.search).get('room');
  });
  const [muted, setMuted] = useState(false);
  const [lofiPlaying, setLofiPlaying] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [bossHitPulse, setBossHitPulse] = useState(false);
  const [closureCountdown, setClosureCountdown] = useState<number | null>(null);
  const prevBossHpRef = useRef<number | null>(null);
  const celebratedRef = useRef<string | null>(null);
  const [notificationsEnabled, setNotificationsEnabled] = useState(false);
  const soundEnabledRef = useRef(true);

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

  const loadContext = useCallback(async (authToken: string) => {
    try {
      const orgRes = await fetch('/api/organizations', {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (!orgRes.ok) return;
      const data = (await orgRes.json()) as { organizations: OrgSummary[] };
      const orgs = data.organizations ?? [];
      setOrganizations(orgs);
      const storedOrg = window.localStorage.getItem(ORG_STORAGE_KEY);
      const chosenOrg = orgs.find((o) => o.id === storedOrg) ?? orgs[0];
      if (!chosenOrg) {
        setOrganizationId(null);
        setSquads([]);
        setTribes([]);
        setSquadId(null);
        return;
      }
      setOrganizationId(chosenOrg.id);
      window.localStorage.setItem(ORG_STORAGE_KEY, chosenOrg.id);

      const squadRes = await fetch(`/api/organizations/${chosenOrg.id}/squads`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (squadRes.ok) {
        const squadData = (await squadRes.json()) as { squads: SquadSummary[] };
        const list = (squadData.squads ?? []).filter((s) => s.status !== 'archived');
        setSquads(list);
        const storedSquad = window.localStorage.getItem(squadStorageKey(chosenOrg.id));
        const chosenSquad = list.find((s) => s.id === storedSquad) ?? list[0];
        setSquadId(chosenSquad?.id ?? null);
        if (chosenSquad) {
          window.localStorage.setItem(squadStorageKey(chosenOrg.id), chosenSquad.id);
        }
      }

      const tribeRes = await fetch(`/api/organizations/${chosenOrg.id}/tribes`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (tribeRes.ok) {
        const tribeData = (await tribeRes.json()) as { tribes: TribeSummary[] };
        setTribes(tribeData.tribes ?? []);
      } else {
        setTribes([]);
      }
    } catch {
      // Contexto é opcional para a sessão; falhas são ignoradas silenciosamente.
    }
  }, []);

  useEffect(() => {
    if (token) {
      void loadContext(token);
    }
  }, [token, contextVersion, loadContext]);

  const handleSelectOrganization = useCallback((id: string) => {
    window.localStorage.setItem(ORG_STORAGE_KEY, id);
    setOrganizationId(id);
    setContextVersion((v) => v + 1);
  }, []);

  const handleSelectSquad = useCallback(
    (id: string) => {
      setSquadId(id || null);
      if (organizationId && id) {
        window.localStorage.setItem(squadStorageKey(organizationId), id);
      }
    },
    [organizationId],
  );

  // Aceitar convite recebido por link (?invite=...) logo após o login.
  useEffect(() => {
    if (!token || !inviteToken) return;
    const invite = inviteToken;
    setInviteToken(null);
    const url = new URL(window.location.href);
    url.searchParams.delete('invite');
    window.history.replaceState({}, '', url.toString());
    void fetch('/api/organizations/invitations/accept', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ token: invite }),
    })
      .then(async (r) => {
        const data = (await r.json().catch(() => ({}))) as { error?: string };
        if (!r.ok) throw new Error(data.error || 'Não foi possível aceitar o convite.');
        pushToast('Convite aceito! Você já faz parte da organização.', 'success');
        setContextVersion((v) => v + 1);
      })
      .catch((err) => {
        pushToast(err instanceof Error ? err.message : 'Não foi possível aceitar o convite.', 'error');
      });
  }, [token, inviteToken, pushToast]);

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
            setUserId(userIdFromToken(data.token));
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
        .then(async (authData: { token?: string; user?: UserProfile; userId?: string; organizationId?: string; squadId?: string }) => {
          if (!authData.token || !authData.user) return;
          setToken(authData.token);
          setUser(authData.user);
          setUserId(authData.userId ?? userIdFromToken(authData.token));
          if (authData.organizationId) {
            setOrganizationId(authData.organizationId);
            window.localStorage.setItem(ORG_STORAGE_KEY, authData.organizationId);
          }
          const roomRes = await fetch('/api/rooms', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${authData.token}`,
              ...(authData.organizationId ? { 'x-organization-id': authData.organizationId } : {}),
            },
            body: JSON.stringify({
              name: 'Sprint 42 — Core & Observabilidade',
              theme: 'deploy',
              previousRoomId: null,
              maxVotesPerUser: 3,
              squadId: authData.squadId,
            }),
          });
          if (roomRes.ok) {
            const created = (await roomRes.json()) as { room: { id: string } };
            setActiveRoomId(created.room.id);
          }
        })
        .catch(() => { });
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

  const handleTimerAlert = useCallback(
    (alert: TimerAlertPayload) => {
      if (!alert || alert.level === 'none') return;

      if (soundEnabledRef.current) {
        retroAudio.playAlert(alert.level);
      }

      const timerLabel = alert.timer === 'topic' ? 'do tópico' : 'da sessão';
      const levelLabel =
        alert.level === 'finished'
          ? 'Tempo encerrado'
          : alert.level === 'urgency'
            ? 'Tempo quase esgotado'
            : 'Tempo de atenção';

      if (
        notificationsEnabled &&
        typeof Notification !== 'undefined' &&
        Notification.permission === 'granted'
      ) {
        try {
          new Notification(`${levelLabel} — timer ${timerLabel}`, {
            body: `${Math.max(0, Math.floor(alert.remainingSec))}s restantes na retrospectiva.`,
            tag: `retro-timer-${alert.timer}-${alert.level}`,
          });
        } catch {
          // Notifications are best-effort and must never break the flow.
        }
      }
    },
    [notificationsEnabled],
  );

  const handleStageBudgetAlert = useCallback(
    (alert: StageBudgetAlertPayload) => {
      if (!alert) return;
      const stage = STAGES.find((s) => s.number === alert.stage);
      const overMin = Math.floor(alert.overBySec / 60);
      const overLabel =
        overMin > 0 ? `${overMin} min` : `${Math.max(1, alert.overBySec)} s`;
      pushToast(
        `Etapa "${stage?.shortTitle ?? alert.stage}" excedeu o orçamento em ${overLabel}.`,
        'info',
      );
    },
    [pushToast],
  );

  const { snapshot, connectionState, loading, sendEvent } = useRetroSocket({
    roomId: activeRoomId,
    token,
    organizationId,
    onToast: pushToast,
    onBossDefeated: triggerVictoryConfetti,
    onRoomClosed: (closedAt) => {
      setClosureCountdown(computeClosureCountdown(closedAt));
    },
    onTimerAlert: handleTimerAlert,
    onStageBudgetAlert: handleStageBudgetAlert,
  });

  // Room-level alert sound preference (facilitator controlled) gates alerts.
  useEffect(() => {
    soundEnabledRef.current = snapshot?.room.alertConfig?.soundEnabled ?? true;
  }, [snapshot]);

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
    setClosureCountdown(null);
    const url = new URL(window.location.href);
    url.searchParams.delete('room');
    window.history.replaceState({}, '', url.toString());
  }, []);

  const handleShareRoomLink = useCallback(
    (roomId: string) => {
      const shareUrl = `${window.location.origin}/?room=${encodeURIComponent(roomId)}`;
      void navigator.clipboard?.writeText(shareUrl).catch(() => { });
      pushToast('Link de convite copiado! Compartilhe com os participantes.', 'success');
    },
    [pushToast],
  );

  const handleLogout = () => {
    retroAudio.stopLofi();
    setLofiPlaying(false);
    setActiveRoomId(null);
    setClosureCountdown(null);
    setToken(null);
    setUser(null);
    setUserId(null);
    setOrganizations([]);
    setOrganizationId(null);
    setSquads([]);
    setTribes([]);
    setSquadId(null);
    setMainView('retrospectives');
  };

  const organizationRole = organizations.find((o) => o.id === organizationId)?.role;
  const isOrgAdmin = organizationRole === 'owner' || organizationRole === 'admin';
  const canManageTeams = isOrgAdmin || squads.some((squad) => squad.my_role === 'lead');
  // Retrospectivas são escopadas ao vínculo: owner/admin veem todas as
  // squads; os demais, apenas as squads em que são lead/member.
  const retroSquads = isOrgAdmin ? squads : squads.filter((squad) => squad.my_role);
  const retroSquadId = retroSquads.some((squad) => squad.id === squadId)
    ? squadId
    : (retroSquads[0]?.id ?? null);
  const effectiveView =
    mainView === 'organization' && isOrgAdmin
      ? 'organization'
      : mainView === 'teams' && canManageTeams
        ? 'teams'
        : 'retrospectives';
  const menuItems: Array<{
    id: 'retrospectives' | 'organization' | 'teams';
    label: string;
    icon: ReactNode;
    visible: boolean;
  }> = [
      { id: 'retrospectives', label: 'Retrospectivas', icon: <LayoutGrid size={14} />, visible: true },
      { id: 'organization', label: 'Organização', icon: <Building2 size={14} />, visible: isOrgAdmin },
      { id: 'teams', label: 'Gestão de times', icon: <Users size={14} />, visible: canManageTeams },
    ];

  return (
    <div className="min-h-screen bg-zinc-50 dark:bg-[#09090B] text-zinc-900 dark:text-zinc-100">
      {/* Toasts */}
      <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm pointer-events-none">
        {toasts.map((t) => (
          <div
            key={t.id}
            role="status"
            className={`pointer-events-auto px-4 py-2.5 rounded-lg border text-xs font-medium shadow-lg backdrop-blur-md ${t.tone === 'error'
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
            setUserId(userIdFromToken(nextToken));
            if (pendingRoomId) {
              enterRoom(pendingRoomId);
            }
          }}
        />
      ) : !activeRoomId ? (
        <div>
          <nav
            aria-label="Navegação principal"
            className="border-b border-zinc-200 dark:border-white/[0.08] bg-white/80 dark:bg-zinc-950/70 backdrop-blur-sm"
          >
            <div className="max-w-7xl mx-auto px-6 py-2.5 flex flex-wrap items-center gap-1.5">
              {menuItems
                .filter((item) => item.visible)
                .map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={effectiveView === item.id ? 'page' : undefined}
                    onClick={() => setMainView(item.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${effectiveView === item.id
                      ? 'bg-violet-600 text-white'
                      : 'text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                      }`}
                  >
                    {item.icon}
                    {item.label}
                  </button>
                ))}
            </div>
          </nav>
          {effectiveView === 'organization' && isOrgAdmin && organizationId ? (
            <main className="relative z-10 max-w-7xl w-full mx-auto px-6 py-10">
              <OrgAdminPanel
                token={token}
                organizations={organizations}
                organizationId={organizationId}
                squads={squads}
                tribes={tribes}
                onContextChanged={() => setContextVersion((v) => v + 1)}
                onClose={() => setMainView('retrospectives')}
                onSelectOrganization={handleSelectOrganization}
              />
            </main>
          ) : effectiveView === 'teams' && canManageTeams && organizationId ? (
            <main className="relative z-10 max-w-7xl w-full mx-auto px-6 py-10">
              <div className={viewingPerson ? 'hidden' : undefined}>
                <TeamManagement
                  token={token}
                  organizationId={organizationId}
                  squads={squads}
                  isOrgAdmin={isOrgAdmin}
                  onContextChanged={() => setContextVersion((v) => v + 1)}
                  onViewPerson={(person, squadName) => setViewingPerson({ person, squadName })}
                />
              </div>
              {viewingPerson && (
                <PersonProfile
                  token={token}
                  organizationId={organizationId}
                  person={viewingPerson.person}
                  squadName={viewingPerson.squadName}
                  onBack={() => setViewingPerson(null)}
                />
              )}
            </main>
          ) : (
            <RoomBrowser
              token={token}
              user={user}
              userId={userId}
              organizations={organizations}
              organizationId={organizationId}
              onSelectOrganization={handleSelectOrganization}
              squads={retroSquads}
              squadId={retroSquadId}
              onSelectSquad={handleSelectSquad}
              onContextChanged={() => setContextVersion((v) => v + 1)}
              darkMode={darkMode}
              onToggleTheme={() => setDarkMode((d) => !d)}
              onLogout={handleLogout}
              onEnterRoom={enterRoom}
              onShareRoomLink={handleShareRoomLink}
            />
          )}
        </div>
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
            organizationName={
              organizations.length > 1
                ? organizations.find((o) => o.id === organizationId)?.name
                : undefined
            }
            squadName={
              squads.length > 1
                ? squads.find((s) => s.id === snapshot.room.squadId)?.name
                : undefined
            }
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
            onExtendSession={() => sendEvent('timer:control', { action: 'extend', extendBySec: 300 })}
            onShortenTopic={() =>
              sendEvent('topic_timer:control', { action: 'shorten', durationSec: 180 })
            }
            onShareRoomLink={handleShareRoomLink}
            onLeaveRoom={leaveRoom}
          />

          <StageStepper
            currentStage={snapshot.room.stage}
            themeId={snapshot.room.theme}
            isFacilitator={snapshot.room.facilitatorEmail === user.email}
            isClosed={Boolean(snapshot.room.closedAt)}
            participants={snapshot.participants}
            onSetStage={(stage: StageNumber) => sendEvent('stage:set', { stage })}
          />

          <main className="relative z-10 flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-6">
            {!snapshot.room.closedAt && (
              <details className="mb-4 group">
                <summary className="cursor-pointer text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200 select-none">
                  Configurar alertas de tempo
                </summary>
                <div className="mt-2 max-w-2xl">
                  <AlertConfigPanel
                    config={snapshot.room.alertConfig}
                    isFacilitator={snapshot.room.facilitatorEmail === user.email}
                    onUpdate={(update) => sendEvent('alert:config', update)}
                    onNotificationsChange={setNotificationsEnabled}
                  />
                </div>
              </details>
            )}

            {snapshot.room.stage === 1 && (
              <LobbyStage
                room={snapshot.room}
                cardsCount={snapshot.cards.length}
                clustersCount={snapshot.clusters.length}
                actionsCount={snapshot.actions.length}
                cards={snapshot.cards}
                actions={snapshot.actions}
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
                actions={snapshot.actions}
                kudos={snapshot.kudos}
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
                voteTargets={snapshot.voteTargets}
                remainingVotes={snapshot.remainingVotes}
                maxVotesPerUser={snapshot.room.maxVotesPerUser}
                isFacilitator={snapshot.room.facilitatorEmail === user.email}
                actions={snapshot.actions}
                kudos={snapshot.kudos}
                onToggleVote={(target) => {
                  retroAudio.playVote();
                  sendEvent('vote:toggle', { targetType: target.type, targetId: target.id });
                }}
                onFinishVoting={() => sendEvent('stage:set', { stage: 5 })}
              />
            )}

            {snapshot.room.stage === 5 && (
              <ActionStage
                room={snapshot.room}
                cards={snapshot.cards}
                clusters={snapshot.clusters}
                participants={snapshot.participants}
                actions={snapshot.actions}
                voteTargets={snapshot.voteTargets}
                kudos={snapshot.kudos}
                isFacilitator={snapshot.room.facilitatorEmail === user.email}
                onTopicTimerControl={(action, payload) =>
                  sendEvent('topic_timer:control', { action, ...payload })
                }
                onCreateAction={(payload) => sendEvent('action:create', payload)}
                onToggleAction={(actionId) => sendEvent('action:toggle', { actionId })}
              />
            )}

            {snapshot.room.stage === 6 && (
              <SummaryStage
                snapshot={snapshot}
                currentUser={user}
                isFacilitator={snapshot.room.facilitatorEmail === user.email}
                onSubmitRoti={(score, comment) =>
                  sendEvent('roti:submit', { score, comment })
                }
                onCloseRoom={() => sendEvent('room:close', {})}
              />
            )}
          </main>
        </div>
      ) : null}

      {closureCountdown !== null && (
        <ClosureOverlay seconds={closureCountdown} onComplete={handleLogout} />
      )}
    </div>
  );
}
