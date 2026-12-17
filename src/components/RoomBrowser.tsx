import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  Flame,
  LogOut,
  Moon,
  Plus,
  RefreshCw,
  Share2,
  Sun,
  Swords,
  Trash2,
  UserRound,
  Users,
} from 'lucide-react';
import { RETRO_THEMES } from '../shared/retroThemes';
import type { RoomSummary, ThemeId, UserProfile } from '../shared/retroTypes';
import { AvatarIcon } from './AvatarIcon';
import type { OrgSummary, SquadSummary } from './OrgAdminPanel';
import { ThemeArtwork } from './ThemeVisuals';

interface RoomBrowserProps {
  token: string;
  user: UserProfile;
  userId?: string | null;
  organizations: OrgSummary[];
  organizationId: string | null;
  onSelectOrganization: (id: string) => void;
  squads: SquadSummary[];
  squadId: string | null;
  onSelectSquad: (id: string) => void;
  onContextChanged: () => void;
  darkMode: boolean;
  onToggleTheme: () => void;
  onLogout: () => void;
  onEnterRoom: (roomId: string) => void;
  onShareRoomLink: (roomId: string) => void;
}

export function RoomBrowser({
  token,
  user,
  userId,
  organizations,
  organizationId,
  onSelectOrganization,
  squads,
  squadId,
  onSelectSquad,
  onContextChanged,
  darkMode,
  onToggleTheme,
  onLogout,
  onEnterRoom,
  onShareRoomLink,
}: RoomBrowserProps) {
  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState('');
  const [theme, setTheme] = useState<ThemeId>('deploy');
  const [previousRoomId, setPreviousRoomId] = useState<string>('');
  const [maxVotesPerUser, setMaxVotesPerUser] = useState(3);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [roomActionError, setRoomActionError] = useState<string | null>(null);
  const [deletingRoomId, setDeletingRoomId] = useState<string | null>(null);
  const [copiedRoomId, setCopiedRoomId] = useState<string | null>(null);
  // Usuário recém-logado pode ainda não participar de nenhuma organização:
  // nesse caso o fluxo principal é criar a primeira organização (spec
  // identity-access), não o formulário de retrospectiva.
  const hasOrganization = organizations.length > 0;
  const [firstOrgName, setFirstOrgName] = useState('');
  const [creatingFirstOrg, setCreatingFirstOrg] = useState(false);

  const contextHeaders = useCallback((): Record<string, string> => ({
    ...(organizationId ? { 'x-organization-id': organizationId } : {}),
    ...(squadId ? { 'x-squad-id': squadId } : {}),
  }), [organizationId, squadId]);
  // Tracks whether we already pre-selected a previous room, so an explicit
  // "Não vincular" choice is never overwritten by a later list reload.
  const hasAutoSelectedPreviousRef = useRef(false);

  const loadRooms = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/rooms', {
        headers: { Authorization: `Bearer ${token}`, ...contextHeaders() },
      });
      if (res.ok) {
        const data = (await res.json()) as { rooms: RoomSummary[] };
        setRooms(data.rooms);
        // Pre-select the most recent room only on the first successful load.
        // Guarding with a ref keeps the user's explicit "Não vincular" choice
        // from being overwritten every time the list reloads.
        if (!hasAutoSelectedPreviousRef.current && data.rooms.length > 0) {
          hasAutoSelectedPreviousRef.current = true;
          setPreviousRoomId((current) => current || data.rooms[0].id);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [token, contextHeaders]);

  useEffect(() => {
    void loadRooms();
  }, [loadRooms]);

  // Trocar de organização/squad zera a seleção de retrospectiva anterior,
  // que é escopada à squad ativa.
  useEffect(() => {
    hasAutoSelectedPreviousRef.current = false;
    setPreviousRoomId('');
  }, [organizationId, squadId]);

  const creatableSquads = squads.filter((squad) => squad.can_create_room);
  const createSquadId =
    (squads.find((squad) => squad.id === squadId)?.can_create_room ? squadId : creatableSquads[0]?.id) ?? null;
  const createSquadName = squads.find((squad) => squad.id === createSquadId)?.name;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!name.trim()) {
      setError('Dê um nome para a retrospectiva.');
      return;
    }
    if (!organizationId) {
      setError('Você ainda não está em nenhuma organização. Crie a sua para começar.');
      return;
    }
    setCreating(true);
    try {
      const res = await fetch('/api/rooms', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          ...(organizationId ? { 'x-organization-id': organizationId } : {}),
        },
        body: JSON.stringify({
          name: name.trim(),
          theme,
          previousRoomId: previousRoomId || null,
          maxVotesPerUser,
          squadId: createSquadId || undefined,
        }),
      });
      const data = (await res.json()) as { room?: { id: string }; error?: string };
      if (!res.ok || !data.room) {
        setError(data.error || 'Não foi possível criar a retrospectiva.');
        return;
      }
      onEnterRoom(data.room.id);
    } catch {
      setError('Não foi possível conectar. Tente novamente.');
    } finally {
      setCreating(false);
    }
  };

  const handleDeleteRoom = async (room: RoomSummary) => {
    const confirmed = window.confirm(
      `Excluir a retrospectiva "${room.name}" e todo o seu conteúdo? Esta ação não pode ser desfeita.`,
    );
    if (!confirmed) return;

    setRoomActionError(null);
    setDeletingRoomId(room.id);
    try {
      const res = await fetch(`/api/rooms/${encodeURIComponent(room.id)}`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${token}`,
          ...(organizationId ? { 'x-organization-id': organizationId } : {}),
        },
      });
      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        setRoomActionError(data.error || 'Não foi possível excluir a sala.');
        return;
      }

      setRooms((current) => current.filter((item) => item.id !== room.id));
      setPreviousRoomId((current) => (current === room.id ? '' : current));
    } catch {
      setRoomActionError('Falha ao conectar com o servidor para excluir a sala.');
    } finally {
      setDeletingRoomId(null);
    }
  };

  const handleCreateFirstOrganization = async (e: React.FormEvent) => {
    e.preventDefault();
    const orgName = firstOrgName.trim();
    if (!orgName) {
      setError('Dê um nome para a nova organização.');
      return;
    }
    setCreatingFirstOrg(true);
    setError(null);
    try {
      const res = await fetch('/api/organizations', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ name: orgName }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error || 'Não foi possível criar a organização.');
        return;
      }
      setFirstOrgName('');
      onContextChanged();
    } catch {
      setError('Não foi possível criar a organização.');
    } finally {
      setCreatingFirstOrg(false);
    }
  };

  const selectedTheme = RETRO_THEMES[theme];

  return (
    <div className="min-h-screen bg-zinc-50 dark:bg-[#09090B] flex flex-col">
      <div
        className={`pointer-events-none fixed inset-x-0 top-16 h-80 bg-gradient-to-b ${selectedTheme.canvasTint} transition-colors duration-300`}
      />

      <header className="sticky top-0 z-20 border-b border-zinc-200 dark:border-white/[0.08] bg-white/80 dark:bg-[#09090B]/80 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-6">
          <div className="flex items-center gap-3 whitespace-nowrap shrink-0">
            <span
              className="h-7 w-7 rounded-lg text-white inline-flex items-center justify-center font-mono text-xs font-bold transition-colors"
              style={{ backgroundColor: selectedTheme.barHex }}
            >
              RL
            </span>
            <span className="text-base font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
              RetroLabs
            </span>
          </div>

          <div className="flex items-center gap-3">
            {organizations.length > 1 && (
              <select
                value={organizationId ?? ''}
                onChange={(e) => onSelectOrganization(e.target.value)}
                aria-label="Organização ativa"
                className="px-2 py-1.5 text-xs rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 focus:outline-none"
              >
                {organizations.map((org) => (
                  <option key={org.id} value={org.id}>{org.name}</option>
                ))}
              </select>
            )}


            <div className="hidden sm:flex items-center gap-2.5 text-xs text-zinc-600 dark:text-zinc-300">
              <AvatarIcon avatar={user.avatar} size="sm" />
              <span className="font-medium">{user.name}</span>
              <span aria-hidden="true" className="text-zinc-400">·</span>
              <span className="font-mono text-zinc-500 dark:text-zinc-400">{user.email}</span>
            </div>

            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={darkMode ? 'Ativar modo claro' : 'Ativar modo escuro'}
              className="h-9 w-9 inline-flex items-center justify-center rounded-lg border border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
            >
              {darkMode ? <Sun size={16} /> : <Moon size={16} />}
            </button>

            <button
              type="button"
              onClick={onLogout}
              className="py-2 px-3 rounded-lg border border-zinc-200 dark:border-white/10 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <LogOut size={14} />
              <span>Sair</span>
            </button>
          </div>
        </div>
      </header>

      <main className="relative z-10 max-w-7xl w-full mx-auto px-6 py-10 grid grid-cols-1 lg:grid-cols-12 gap-8">

        {!hasOrganization && (
          <section className="lg:col-span-12 bg-white dark:bg-zinc-900/90 border border-zinc-200 dark:border-white/[0.08] rounded-xl p-6">
            <div className="mb-5">
              <h1 className="text-lg font-bold text-zinc-900 dark:text-zinc-100">
                Crie sua organização
              </h1>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                Você entrou com uma conta nova e ainda não participa de nenhuma
                organização. Crie a sua para começar a usar — depois, você pode
                convidar as pessoas do seu time.
              </p>
            </div>
            <form onSubmit={handleCreateFirstOrganization} className="space-y-4 max-w-md">
              <div>
                <label
                  htmlFor="first-org-name"
                  className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5"
                >
                  Nome da organização
                </label>
                <input
                  id="first-org-name"
                  value={firstOrgName}
                  onChange={(e) => setFirstOrgName(e.target.value)}
                  placeholder="Ex.: Minha empresa"
                  className="w-full px-3 py-2.5 rounded-lg border border-zinc-300 dark:border-white/10 bg-white dark:bg-zinc-950 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none"
                />
              </div>
              {error && (
                <div className="p-2.5 rounded-lg border border-rose-500/30 bg-rose-500/10 text-xs text-rose-600 dark:text-rose-300">
                  {error}
                </div>
              )}
              <button
                type="submit"
                disabled={creatingFirstOrg}
                className="py-2.5 px-4 rounded-lg disabled:opacity-60 text-sm font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap bg-zinc-900 text-white dark:bg-white dark:text-zinc-900"
              >
                <Plus size={16} />
                <span>{creatingFirstOrg ? 'Criando organização...' : 'Criar organização'}</span>
              </button>
            </form>
          </section>
        )}

        {/* Create Room Column */}
        {hasOrganization && (
          <section className="lg:col-span-5 bg-white dark:bg-zinc-900/90 border border-zinc-200 dark:border-white/[0.08] rounded-xl p-6 self-start">
            <div className="mb-5">
              <h1 className="text-lg font-bold text-zinc-900 dark:text-zinc-100">
                Nova retrospectiva
              </h1>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                Escolha o estilo visual. Se quiser, vincule a retrospectiva anterior para acompanhar a evolução do time.
              </p>
            </div>

            {!createSquadId ? (
              <div className="p-3.5 rounded-lg border border-amber-500/30 bg-amber-500/10 text-xs leading-relaxed text-amber-700 dark:text-amber-300">
                {squads.length === 0 ? (
                  <>
                    Você ainda não está vinculado a nenhuma squad desta organização, por isso não
                    consegue criar retrospectivas. Peça para um líder da sua squad ou para um
                    administrador vincular você a uma squad.
                  </>
                ) : (
                  <>
                    Você participa das retrospectivas das suas squads, mas não pode criar salas:
                    a criação exige liderança da squad com cadastro de pessoa vinculado ao seu
                    login. Peça a um líder da sua squad ou a um administrador.
                  </>
                )}
              </div>
            ) : (
              <form onSubmit={handleCreate} className="space-y-4">
                <div>
                  <label
                    htmlFor="room-name"
                    className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5"
                  >
                    Nome da retrospectiva
                  </label>
                  <input
                    id="room-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Ex.: Sprint 42 — Checkout"
                    className={`w-full px-3 py-2 text-sm rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 ${selectedTheme.accentRing}`}
                  />
                </div>

                <div>
                  <span className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-2">
                    Estilo visual
                  </span>
                  <div className="grid grid-cols-2 gap-2.5">
                    {(Object.keys(RETRO_THEMES) as ThemeId[]).map((id) => {
                      const cfg = RETRO_THEMES[id];
                      const active = theme === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => setTheme(id)}
                          aria-pressed={active}
                          className={`group rounded-lg border overflow-hidden text-left transition-all ${active
                            ? `${cfg.accentBorder} ${cfg.accentSoftBg} ring-1 ring-inset ring-current/15`
                            : 'border-zinc-200 dark:border-white/10 hover:border-zinc-300 dark:hover:border-white/20'
                            }`}
                        >
                          <ThemeArtwork
                            themeId={id}
                            className="aspect-video w-full"
                            imgClassName="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                            overlayClassName="bg-gradient-to-t from-zinc-950/90 via-zinc-950/35 to-transparent"
                          >
                            <div className="absolute bottom-1.5 left-2 right-2 flex items-center justify-between gap-1 text-white">
                              <span className="text-xs font-semibold truncate">
                                {cfg.emoji} {cfg.name}
                              </span>
                            </div>
                          </ThemeArtwork>
                          <div className="p-2.5">
                            <div className={`text-[11px] font-medium text-zinc-700 dark:text-zinc-300 truncate ${cfg.headingClass ?? ''}`}>
                              {cfg.hookTitle ?? `Boss: ${cfg.bossName}`}
                            </div>
                            <div className="text-[10px] font-mono text-zinc-500 dark:text-zinc-400 mt-0.5 truncate">
                              {cfg.hookDescription ?? `${cfg.columns.length} colunas`}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  <div className="mt-3 pt-3 border-t border-zinc-200 dark:border-white/[0.08] space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className={`font-semibold ${selectedTheme.accentText} ${selectedTheme.headingClass ?? ''}`}>
                        {selectedTheme.emoji} {selectedTheme.name}
                      </span>
                      <span className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                        {selectedTheme.columns.length} colunas
                      </span>
                    </div>
                    <div className="text-xs text-zinc-500 dark:text-zinc-400 font-mono leading-relaxed">
                      {selectedTheme.columns.map((c) => `${c.emoji} ${c.title}`).join(' · ')}
                    </div>
                  </div>
                </div>

                {squads.length > 1 && (
                  <div>
                    <label
                      htmlFor="room-squad"
                      className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5"
                    >
                      Squad
                    </label>
                    <select
                      id="room-squad"
                      value={squadId ?? ''}
                      onChange={(e) => onSelectSquad(e.target.value)}
                      className={`w-full px-3 py-2 text-xs rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 ${selectedTheme.accentRing}`}
                    >
                      {squads.map((squad) => (
                        <option key={squad.id} value={squad.id}>{squad.name}</option>
                      ))}
                    </select>
                  </div>
                )}

                {createSquadId && squadId && createSquadId !== squadId && (
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    A nova retrospectiva será criada na squad <strong>{createSquadName}</strong>, onde
                    você é líder com cadastro vinculado.
                  </p>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="prev-sprint"
                      className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5"
                    >
                      Vincular retrospectiva anterior
                    </label>
                    <select
                      id="prev-sprint"
                      value={previousRoomId}
                      onChange={(e) => setPreviousRoomId(e.target.value)}
                      className={`w-full px-3 py-2 text-xs rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 ${selectedTheme.accentRing}`}
                    >
                      <option value="">Não vincular</option>
                      {rooms.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name} ({r.completedActionCount}/{r.actionCount} ações)
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="votes-limit"
                      className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5"
                    >
                      Votos por pessoa
                    </label>
                    <select
                      id="votes-limit"
                      value={maxVotesPerUser}
                      onChange={(e) => setMaxVotesPerUser(Number(e.target.value))}
                      className={`w-full px-3 py-2 text-xs font-mono rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 ${selectedTheme.accentRing}`}
                    >
                      <option value={3}>3 votos (padrão)</option>
                      <option value={5}>5 votos</option>
                      <option value={7}>7 votos</option>
                    </select>
                  </div>
                </div>

                {error && (
                  <div className="p-2.5 rounded-lg border border-rose-500/30 bg-rose-500/10 text-xs text-rose-600 dark:text-rose-300">
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={creating}
                  className={`w-full py-2.5 px-4 rounded-lg disabled:opacity-60 text-sm font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${selectedTheme.accentBg}`}
                >
                  <Plus size={16} />
                  <span>{creating ? 'Criando retrospectiva...' : 'Criar retrospectiva'}</span>
                </button>
              </form>
            )}
          </section>
        )}

        {/* Existing Rooms Column */}
        {hasOrganization && (
          <section className="lg:col-span-7 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-zinc-900 dark:text-zinc-100">
                  Suas retrospectivas
                </h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Retome uma sessão em andamento ou consulte o histórico do time.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void loadRooms()}
                aria-label="Atualizar lista de salas"
                className="py-2 px-3 rounded-lg border border-zinc-200 dark:border-white/10 text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 inline-flex items-center gap-1.5"
              >
                <RefreshCw size={14} />
                <span>Atualizar</span>
              </button>
            </div>

            {roomActionError && (
              <div role="alert" className="p-2.5 rounded-lg border border-rose-500/30 bg-rose-500/10 text-xs text-rose-600 dark:text-rose-300">
                {roomActionError}
              </div>
            )}

            {loading ? (
              <div className="space-y-3">
                {[1, 2].map((i) => (
                  <div
                    key={i}
                    className="h-24 rounded-xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-zinc-900/60 animate-pulse"
                  />
                ))}
              </div>
            ) : rooms.length === 0 ? (
              <div className="rounded-xl border border-dashed border-zinc-300 dark:border-white/15 p-8 text-center text-sm text-zinc-500 dark:text-zinc-400">
                Nenhuma retrospectiva registrada ainda. Crie a primeira ao lado.
              </div>
            ) : (
              <div className="space-y-3">
                {rooms.map((r) => {
                  const cfg = RETRO_THEMES[r.theme];
                  const isFacilitator = r.facilitatorEmail === user.email;
                  return (
                    <div
                      key={r.id}
                      className="rounded-xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-zinc-900/90 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:border-zinc-300 dark:hover:border-white/20 transition-colors"
                    >
                      <div className="flex items-center gap-4 min-w-0">
                        <ThemeArtwork
                          themeId={r.theme}
                          className="w-20 sm:w-24 aspect-video rounded-lg shrink-0 border border-zinc-200 dark:border-white/10"
                          overlayClassName="bg-gradient-to-t from-zinc-950/60 to-transparent"
                        />

                        <div className="space-y-1.5 min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-sm">{cfg.emoji}</span>
                            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                              {r.name}
                            </h3>
                            {r.closedAt && (
                              <span
                                data-testid={`closed-badge-${r.id}`}
                                className="px-1.5 py-0.5 rounded border border-zinc-300 dark:border-white/15 text-[10px] font-semibold uppercase tracking-wide text-zinc-600 dark:text-zinc-300 whitespace-nowrap"
                              >
                                Encerrada
                              </span>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-500 dark:text-zinc-400 font-mono">
                            <span className={cfg.accentText}>{cfg.name}</span>
                            <span aria-hidden="true">·</span>
                            <span
                              className="inline-flex items-center gap-1 min-w-0"
                              title={`Facilitador: ${r.facilitatorName} (${r.facilitatorEmail})`}
                              aria-label={`Facilitador: ${r.facilitatorName} (${r.facilitatorEmail})`}
                            >
                              <UserRound size={12} className="shrink-0" />
                              <span className="truncate">
                                Facilitador:{' '}
                                {isFacilitator || (userId && r.facilitatorUserId === userId) ? (
                                  <span className="font-semibold text-zinc-700 dark:text-zinc-200">
                                    você
                                  </span>
                                ) : (
                                  `${r.facilitatorName} (${r.facilitatorEmail})`
                                )}
                              </span>
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{r.closedAt ? 'Somente leitura' : `Etapa ${r.stage}/6`}</span>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1">
                              <Users size={12} />
                              {r.participantCount} {r.participantCount === 1 ? 'pessoa' : 'pessoas'}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1">
                              <Swords size={12} />
                              {r.bossDefeated
                                ? 'Meta atingida'
                                : `Energia da sessão ${Math.round((r.bossHp / Math.max(1, r.bossMaxHp)) * 100)}%`}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1">
                              <Flame size={12} className={r.streakMultiplier > 1 ? 'text-amber-500' : ''} />
                              {r.streakMultiplier > 1 ? `${r.streakMultiplier.toFixed(1)}x combo` : 'Sem combo'}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>
                              Ações {r.completedActionCount} de {r.actionCount}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            onShareRoomLink(r.id);
                            setCopiedRoomId(r.id);
                            window.setTimeout(() => setCopiedRoomId((cur) => (cur === r.id ? null : cur)), 2000);
                          }}
                          aria-label={`Copiar link de convite da sala ${r.name}`}
                          className="py-2 px-3 rounded-lg border border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
                        >
                          {copiedRoomId === r.id ? <Check size={13} className="text-emerald-500" /> : <Share2 size={13} />}
                          <span>{copiedRoomId === r.id ? 'Copiado' : 'Convidar'}</span>
                        </button>

                        {isFacilitator && (
                          <button
                            type="button"
                            disabled={deletingRoomId === r.id}
                            onClick={() => void handleDeleteRoom(r)}
                            aria-label={`Excluir sala ${r.name}`}
                            className="py-2 px-3 rounded-lg border border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 disabled:opacity-50 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
                          >
                            <Trash2 size={13} />
                            <span>{deletingRoomId === r.id ? 'Excluindo...' : 'Excluir'}</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => onEnterRoom(r.id)}
                          className={`py-2 px-4 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 ${cfg.accentBg}`}
                        >
                          <span>{r.closedAt ? 'Ver resumo' : 'Entrar'}</span>
                          <ArrowRight size={14} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}
      </main>
    </div>
  );
}
