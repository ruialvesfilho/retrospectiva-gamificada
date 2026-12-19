import { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, ChevronDown, Compass, Eye, Pencil, Plus, Search, Trash2, UserCheck, UserX } from 'lucide-react';
import type { OrgMemberSummary, PersonSummary, SquadMemberAdminSummary, SquadSummary } from './OrgAdminPanel';
import { IntegranteFormModal, SENIORITY_LABEL } from './IntegranteFormModal';
import { SquadIntelligence } from './SquadIntelligence';

const STATUS_BADGE: Record<string, { label: string; className: string }> = {
    active: { label: 'Disponível', className: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300' },
    on_leave: { label: 'Em licença', className: 'border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-300' },
    terminated: { label: 'Desligado', className: 'border-zinc-400/30 bg-zinc-400/10 text-zinc-500 dark:text-zinc-400' },
};

interface TeamManagementProps {
    token: string;
    organizationId: string;
    squads: SquadSummary[];
    isOrgAdmin: boolean;
    onViewPerson?: (person: PersonSummary, squadName: string) => void;
    onContextChanged?: () => void;
}

interface IntegranteRow {
    key: string;
    person?: PersonSummary;
    access?: SquadMemberAdminSummary;
    personSquadName?: string | null;
    name: string;
    email: string;
}

type ModalState =
    | { mode: 'create'; presetUserId?: string | null }
    | { mode: 'edit'; person: PersonSummary }
    | null;

function initials(name: string): string {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return '?';
    const first = parts[0]?.[0] ?? '';
    const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : '';
    return `${first}${last}`.toUpperCase();
}

function formatDateBr(iso: string | null): string | null {
    if (!iso) return null;
    const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
}

export function TeamManagement({ token, organizationId, squads, isOrgAdmin, onViewPerson, onContextChanged }: TeamManagementProps) {
    const managedSquads = useMemo(
        () => squads.filter((s) => s.status !== 'archived' && (isOrgAdmin || s.my_role === 'lead')),
        [squads, isOrgAdmin],
    );
    const [selectedSquadId, setSelectedSquadId] = useState<string | null>(null);
    const [persons, setPersons] = useState<PersonSummary[]>([]);
    const [members, setMembers] = useState<SquadMemberAdminSummary[]>([]);
    const [orgMembers, setOrgMembers] = useState<OrgMemberSummary[]>([]);
    const [loading, setLoading] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(null);
    const [modal, setModal] = useState<ModalState>(null);
    const [section, setSection] = useState<'members' | 'indicators'>('members');
    const [peopleSearch, setPeopleSearch] = useState('');
    const [peopleFilter, setPeopleFilter] = useState<'all' | 'leaders' | 'unlinked' | 'noaccess'>('all');
    const [openMenu, setOpenMenu] = useState<string | null>(null);
    const [editingMission, setEditingMission] = useState(false);
    const [missionDraft, setMissionDraft] = useState('');
    const [missionError, setMissionError] = useState<string | null>(null);
    const [missionOverride, setMissionOverride] = useState<{ squadId: string; mission: string | null } | null>(null);

    const selectedSquad = managedSquads.find((s) => s.id === selectedSquadId) ?? null;
    const displayMission: string | null =
        missionOverride && selectedSquad && missionOverride.squadId === selectedSquad.id
            ? missionOverride.mission
            : selectedSquad?.mission ?? null;

    // Trocar de squad descarta qualquer rascunho de missão em edição.
    useEffect(() => {
        setEditingMission(false);
        setMissionDraft('');
        setMissionError(null);
        setMissionOverride(null);
    }, [selectedSquadId]);

    useEffect(() => {
        if (!managedSquads.some((s) => s.id === selectedSquadId)) {
            setSelectedSquadId(managedSquads[0]?.id ?? null);
        }
    }, [managedSquads, selectedSquadId]);

    const request = useCallback(
        async <T,>(path: string, init?: RequestInit): Promise<T> => {
            const res = await fetch(path, {
                ...init,
                headers: {
                    Authorization: `Bearer ${token}`,
                    'Content-Type': 'application/json',
                    ...(init?.headers ?? {}),
                },
            });
            if (res.status === 204) return null as T;
            const data = (await res.json().catch(() => ({}))) as T & { error?: string };
            if (!res.ok) throw new Error(data.error || 'Falha na requisição.');
            return data;
        },
        [token],
    );

    const startEditMission = () => {
        if (!selectedSquad) return;
        setMissionDraft(displayMission ?? '');
        setMissionError(null);
        setEditingMission(true);
    };

    const cancelEditMission = () => {
        setEditingMission(false);
        setMissionError(null);
        setMissionDraft('');
    };

    const saveMission = async () => {
        if (!selectedSquad) return;
        const mission = missionDraft.trim() || null;
        setBusy(true);
        setMissionError(null);
        try {
            await request(`/api/organizations/${organizationId}/squads/${selectedSquad.id}`, {
                method: 'PATCH',
                body: JSON.stringify({ mission }),
            });
            setMissionOverride({ squadId: selectedSquad.id, mission });
            setEditingMission(false);
            setMissionDraft('');
            onContextChanged?.();
        } catch (err) {
            setMissionError(err instanceof Error ? err.message : 'Não foi possível salvar a missão.');
        } finally {
            setBusy(false);
        }
    };

    const load = useCallback(async () => {
        if (!selectedSquadId) return;
        setLoading(true);
        setError(null);
        try {
            const [personsRes, membersRes] = await Promise.all([
                request<{ persons: PersonSummary[] }>(
                    `/api/organizations/${organizationId}/squads/${selectedSquadId}/persons`,
                ),
                request<{ members: SquadMemberAdminSummary[] }>(
                    `/api/organizations/${organizationId}/squads/${selectedSquadId}/members`,
                ),
            ]);
            setPersons(personsRes.persons ?? []);
            setMembers(membersRes.members ?? []);
            if (isOrgAdmin) {
                try {
                    const orgRes = await request<{ members: OrgMemberSummary[] }>(
                        `/api/organizations/${organizationId}/members`,
                    );
                    setOrgMembers(orgRes.members ?? []);
                } catch {
                    setOrgMembers([]);
                }
            }
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Não foi possível carregar os integrantes.');
        } finally {
            setLoading(false);
        }
    }, [organizationId, selectedSquadId, request, isOrgAdmin]);

    useEffect(() => {
        void load();
    }, [load]);

    const rows: IntegranteRow[] = useMemo(() => {
        const accessByUser = new Map(members.map((m) => [m.user_id, m]));
        const result: IntegranteRow[] = persons.map((p) => ({
            key: `person-${p.id}`,
            person: p,
            access: p.user_id ? accessByUser.get(p.user_id) : undefined,
            name: p.name,
            email: p.email,
        }));
        for (const access of members) {
            if (!persons.some((p) => p.user_id === access.user_id)) {
                result.push({
                    key: `access-${access.id}`,
                    access,
                    personSquadName: access.person_squad_name ?? null,
                    name: access.name,
                    email: access.email,
                });
            }
        }
        return result;
    }, [persons, members]);

    const seniorityCounts = useMemo(() => {
        const counts = new Map<string, number>();
        for (const row of rows) {
            const seniority = row.person?.seniority ?? row.access?.seniority ?? null;
            if (seniority) counts.set(seniority, (counts.get(seniority) ?? 0) + 1);
        }
        return [...counts.entries()].sort((a, b) => a[0].localeCompare(b[0]));
    }, [rows]);

    const runAction = async (action: () => Promise<string>, fallback: string) => {
        setBusy(true);
        setError(null);
        setNotice(null);
        try {
            const message = await action();
            setNotice(message);
            await load();
        } catch (err) {
            setError(err instanceof Error ? err.message : fallback);
        } finally {
            setBusy(false);
        }
    };

    const grantAccess = (person: PersonSummary) => {
        if (!selectedSquadId || !person.user_id) return;
        void runAction(
            async () => {
                await request(`/api/organizations/${organizationId}/squads/${selectedSquadId}/members`, {
                    method: 'POST',
                    body: JSON.stringify({ userId: person.user_id, squadRole: 'member' }),
                });
                return `Acesso concedido a ${person.name}.`;
            },
            'Não foi possível conceder o acesso.',
        );
    };

    const removeAccess = (row: IntegranteRow) => {
        if (!selectedSquadId || !row.access) return;
        if (!window.confirm(`Remover o acesso de ${row.name} a esta squad? A conta e o cadastro de pessoa são mantidos.`)) return;
        void runAction(
            async () => {
                await request(
                    `/api/organizations/${organizationId}/squads/${selectedSquadId}/members/${row.access?.user_id}`,
                    { method: 'DELETE' },
                );
                return `Acesso de ${row.name} removido.`;
            },
            'Não foi possível remover o acesso.',
        );
    };

    const deletePerson = (person: PersonSummary) => {
        if (!selectedSquadId) return;
        if (
            !window.confirm(
                `Excluir o cadastro de ${person.name} desta squad? A conta de login (se houver), o vínculo com a organização e os acessos a outras squads são mantidos. Esta ação não pode ser desfeita.`,
            )
        ) return;
        void runAction(
            async () => {
                await request(
                    `/api/organizations/${organizationId}/squads/${selectedSquadId}/persons/${person.id}`,
                    { method: 'DELETE' },
                );
                return `Cadastro de ${person.name} excluído.`;
            },
            'Não foi possível excluir o cadastro.',
        );
    };

    // ── Derivações do padrão visual (mesmas definições da Organização) ─────
    const rowHasPersonElsewhere = (row: IntegranteRow) => !row.person && Boolean(row.personSquadName);
    const rowLinkMissing = (row: IntegranteRow) => !row.person?.user_id && !rowHasPersonElsewhere(row);
    const rowNoAccess = (row: IntegranteRow) => !row.access;
    const peopleQuery = peopleSearch.trim().toLowerCase();
    const visibleRows = rows.filter((row) => {
        const jobTitle = row.person?.job_title ?? row.access?.job_title ?? '';
        if (peopleQuery && !`${row.name} ${row.email} ${jobTitle}`.toLowerCase().includes(peopleQuery)) return false;
        if (peopleFilter === 'leaders') return row.access?.squad_role === 'lead';
        if (peopleFilter === 'unlinked') return rowLinkMissing(row);
        if (peopleFilter === 'noaccess') return rowNoAccess(row);
        return true;
    });
    const filterCounts = {
        all: rows.length,
        leaders: rows.filter((r) => r.access?.squad_role === 'lead').length,
        unlinked: rows.filter((r) => rowLinkMissing(r)).length,
        noaccess: rows.filter((r) => rowNoAccess(r)).length,
    };
    const toggleMenu = (key: string) => setOpenMenu((prev) => (prev === key ? null : key));
    const selectSquad = (id: string) => {
        setSelectedSquadId(id);
        setPeopleSearch('');
        setPeopleFilter('all');
        setOpenMenu(null);
    };
    const squadRoleLabel = (squad: SquadSummary) =>
        squad.my_role === 'lead' ? 'Líder' : isOrgAdmin ? 'Admin' : null;

    const chipBase = 'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold whitespace-nowrap';
    const chipLead = `${chipBase} border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300`;
    const chipMember = `${chipBase} border-zinc-300 dark:border-white/15 bg-zinc-100 dark:bg-white/5 text-zinc-600 dark:text-zinc-300`;
    const chipOk = `${chipBase} border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-300`;
    const chipWarn = `${chipBase} border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-200`;
    const chipOtherSquad = `${chipBase} border-violet-500/40 bg-violet-500/10 text-violet-700 dark:text-violet-300`;
    const chipMuted = `${chipBase} border-dashed border-zinc-300 dark:border-white/20 text-zinc-500 dark:text-zinc-400`;
    const menuClass =
        'absolute right-0 top-full z-30 mt-1 min-w-[200px] rounded-lg border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-900 shadow-xl p-1';
    const menuItemClass =
        'flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-60';
    const hoverActionClass =
        'inline-flex h-8 w-8 items-center justify-center rounded-full border border-zinc-200 bg-white text-zinc-600 shadow-sm transition-colors hover:border-violet-600 hover:bg-violet-600 hover:text-white disabled:opacity-60 dark:border-white/10 dark:bg-zinc-800 dark:text-zinc-200';
    const hoverDangerClass =
        'inline-flex h-8 w-8 items-center justify-center rounded-full border border-zinc-200 bg-white text-rose-600 shadow-sm transition-colors hover:border-rose-600 hover:bg-rose-600 hover:text-white disabled:opacity-60 dark:border-white/10 dark:bg-zinc-800 dark:text-rose-300';
    const statChipClass =
        'inline-flex items-center gap-1.5 rounded-full border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-950 px-3 py-1.5 text-xs text-zinc-600 dark:text-zinc-300';
    const tabButtonClass = (active: boolean) =>
        `px-3.5 py-2 rounded-t-lg text-xs font-semibold border border-b-0 -mb-px ${active
            ? 'border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-50'
            : 'border-transparent text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-100'
        }`;
    const inputClass =
        'w-full px-3 py-2 text-xs rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-zinc-400/40';
    const buttonClass =
        'px-3 py-2 rounded-lg border border-zinc-200 dark:border-white/10 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-60';
    const avatarPalette = ['bg-emerald-300', 'bg-sky-300', 'bg-amber-300', 'bg-rose-300', 'bg-violet-300', 'bg-teal-300'];
    const avatarColorOf = (name: string) => avatarPalette[(name.length + (name.charCodeAt(0) || 0)) % avatarPalette.length];

    if (managedSquads.length === 0) {
        return (
            <section className="rounded-xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-zinc-900/90 p-5">
                <h2 className="text-base font-bold text-zinc-900 dark:text-zinc-100">Gestão de times</h2>
                <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
                    Nenhuma squad ativa disponível para gestão. Você precisa liderar uma squad (ou ter papel de
                    administrador da organização) para gerir integrantes aqui.
                </p>
            </section>
        );
    }

    return (
        <section className="relative rounded-xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-zinc-900/90" aria-label="Gestão de times">
            {openMenu && (
                <button
                    type="button"
                    aria-label="Fechar menu"
                    className="fixed inset-0 z-20 cursor-default"
                    onClick={() => setOpenMenu(null)}
                />
            )}

            {/* Cabeçalho */}
            <div className="flex flex-wrap items-start gap-3 p-5 pb-3">
                <div className="min-w-0">
                    <h1 className="text-base font-bold text-zinc-900 dark:text-zinc-50">Gestão de times</h1>
                </div>
                <div className="ml-auto flex flex-wrap items-center gap-2">
                    <span className="relative">
                        <button
                            type="button"
                            disabled={loading || busy}
                            onClick={() => toggleMenu('squad-switcher')}
                            className="inline-flex items-center gap-2 rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-xs font-medium text-zinc-800 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-60"
                            aria-haspopup="menu"
                            aria-expanded={openMenu === 'squad-switcher'}
                            aria-label="Selecionar squad para gestão"
                        >
                            <span className="max-w-[200px] truncate">{selectedSquad?.name ?? 'Selecionar squad'}</span>
                            {selectedSquad && squadRoleLabel(selectedSquad) && (
                                <span className="rounded-full bg-indigo-500/15 px-2 py-0.5 text-[10px] font-bold text-indigo-600 dark:text-indigo-300">
                                    {squadRoleLabel(selectedSquad)}
                                </span>
                            )}
                            <ChevronDown size={13} />
                        </button>
                        {openMenu === 'squad-switcher' && (
                            <span className={`${menuClass} z-40 min-w-[240px]`} role="menu">
                                <span className="block px-2.5 pb-1 pt-1.5 text-[10px] font-bold uppercase tracking-wide text-zinc-400">
                                    Squads sob sua gestão
                                </span>
                                {managedSquads.map((squad) => (
                                    <button
                                        key={squad.id}
                                        type="button"
                                        disabled={busy || squad.id === selectedSquadId}
                                        className={menuItemClass}
                                        onClick={() => selectSquad(squad.id)}
                                    >
                                        <span className="flex-1 truncate text-left">{squad.name}</span>
                                        {squadRoleLabel(squad) && (
                                            <span className="text-[10px] text-zinc-400">{squadRoleLabel(squad)}</span>
                                        )}
                                        {squad.id === selectedSquadId && <span className="text-[10px] text-zinc-400">(atual)</span>}
                                    </button>
                                ))}
                            </span>
                        )}
                    </span>
                    <button
                        type="button"
                        disabled={!selectedSquadId || busy}
                        onClick={() => setModal({ mode: 'create' })}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-3 py-2 text-xs font-semibold text-white hover:bg-violet-500 disabled:opacity-60"
                    >
                        <Plus size={14} /> Adicionar integrante
                    </button>
                </div>
            </div>

            {/* Missão da squad em destaque */}
            <div
                className={`group mx-5 mb-3 flex items-start gap-3 rounded-xl border px-4 py-3 ${displayMission
                    ? 'border-violet-500/20 bg-violet-500/[0.05]'
                    : 'border-zinc-200 bg-zinc-50 dark:border-white/10 dark:bg-zinc-950/60'}`}
            >
                <span
                    aria-hidden="true"
                    className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${displayMission
                        ? 'bg-violet-500/15 text-violet-600 dark:text-violet-300'
                        : 'bg-zinc-500/10 text-zinc-400 dark:text-zinc-500'}`}
                >
                    <Compass size={16} />
                </span>
                <div className="min-w-0 flex-1">
                    <p className={`text-[10px] font-bold uppercase tracking-wide ${displayMission ? 'text-violet-600 dark:text-violet-300' : 'text-zinc-400 dark:text-zinc-500'}`}>
                        Missão da squad
                    </p>
                    {editingMission ? (
                        <div className="mt-1.5">
                            <textarea
                                aria-label="Missão da squad"
                                autoFocus
                                rows={2}
                                value={missionDraft}
                                onChange={(e) => setMissionDraft(e.target.value)}
                                placeholder="Descreva a missão da squad…"
                                className={`${inputClass} resize-y text-sm`}
                            />
                            {missionError && (
                                <p role="alert" className="mt-1.5 text-xs font-medium text-rose-600 dark:text-rose-300">
                                    {missionError}
                                </p>
                            )}
                            <div className="mt-2 flex items-center gap-2">
                                <button
                                    type="button"
                                    disabled={busy}
                                    onClick={saveMission}
                                    className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-500 disabled:opacity-60"
                                >
                                    <Check size={13} /> {busy ? 'Salvando…' : 'Salvar'}
                                </button>
                                <button
                                    type="button"
                                    disabled={busy}
                                    onClick={cancelEditMission}
                                    className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-semibold text-zinc-600 hover:bg-zinc-100 disabled:opacity-60 dark:border-white/15 dark:text-zinc-300 dark:hover:bg-zinc-800"
                                >
                                    Cancelar
                                </button>
                            </div>
                        </div>
                    ) : (
                        <p className={displayMission
                            ? 'mt-0.5 max-w-3xl text-sm font-medium text-zinc-800 dark:text-zinc-100'
                            : 'mt-0.5 text-sm text-zinc-500 dark:text-zinc-400'}
                        >
                            {displayMission || 'Missão não definida — defina em Organização → Squads.'}
                        </p>
                    )}
                </div>
                {selectedSquad && !editingMission && (
                    <button
                        type="button"
                        title="Editar missão"
                        aria-label="Editar missão da squad"
                        onClick={startEditMission}
                        className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-zinc-200 bg-white text-zinc-500 shadow-sm transition-opacity duration-150 hover:text-violet-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 dark:border-white/15 dark:bg-zinc-900 dark:text-zinc-400 dark:hover:text-violet-300 lg:opacity-0 lg:group-hover:opacity-100 lg:group-focus-within:opacity-100"
                    >
                        <Pencil size={13} />
                    </button>
                )}
            </div>

            {/* Indicadores da squad (aba Integrantes) */}
            {section === 'members' && (
                <div className="flex flex-wrap items-center gap-2 px-5 pb-3">
                    <span className={statChipClass}>👥 <b className="text-zinc-900 dark:text-zinc-50">{rows.length}</b> {rows.length === 1 ? 'integrante' : 'integrantes'}</span>
                    <span className={statChipClass}>⭐ <b className="text-zinc-900 dark:text-zinc-50">{filterCounts.leaders}</b> {filterCounts.leaders === 1 ? 'líder' : 'líderes'}</span>
                    {seniorityCounts.map(([seniority, count]) => (
                        <span key={seniority} className={statChipClass}>
                            {count} {SENIORITY_LABEL[seniority] ?? seniority}
                        </span>
                    ))}
                    {seniorityCounts.length === 0 && (
                        <span className={statChipClass}>Sem senioridade registrada</span>
                    )}
                    {filterCounts.unlinked > 0 && (
                        <button
                            type="button"
                            className={`${statChipClass} border-amber-500/40 bg-amber-500/10 font-semibold text-amber-700 dark:text-amber-200 hover:brightness-125`}
                            onClick={() => setPeopleFilter('unlinked')}
                        >
                            ⚠ {filterCounts.unlinked} {filterCounts.unlinked === 1 ? 'pessoa sem' : 'pessoas sem'} login/ficha vinculada
                        </button>
                    )}
                    {filterCounts.noaccess > 0 && (
                        <button
                            type="button"
                            className={`${statChipClass} border-rose-500/40 bg-rose-500/10 font-semibold text-rose-700 dark:text-rose-200 hover:brightness-125`}
                            onClick={() => setPeopleFilter('noaccess')}
                        >
                            ⚠ {filterCounts.noaccess} {filterCounts.noaccess === 1 ? 'pessoa sem' : 'pessoas sem'} acesso à squad
                        </button>
                    )}
                </div>
            )}

            {/* Abas */}
            <div className="flex items-end gap-1 px-5" role="tablist" aria-label="Seções da gestão de times">
                <button type="button" role="tab" aria-selected={section === 'members'} className={tabButtonClass(section === 'members')} onClick={() => setSection('members')}>
                    Integrantes
                </button>
                <button type="button" role="tab" aria-selected={section === 'indicators'} className={tabButtonClass(section === 'indicators')} onClick={() => setSection('indicators')}>
                    Indicadores
                </button>
            </div>

            <div className="border-t border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-950/60 p-5">
                {error && (
                    <div role="alert" className="mb-4 rounded-lg border border-rose-500/30 bg-rose-500/10 p-2.5 text-xs text-rose-600 dark:text-rose-300">
                        {error}
                    </div>
                )}
                {notice && (
                    <div role="status" className="mb-4 inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-2.5 text-xs text-emerald-700 dark:text-emerald-300">
                        <Check size={13} /> {notice}
                    </div>
                )}

                {section === 'indicators' && selectedSquad ? (
                    <SquadIntelligence
                        token={token}
                        organizationId={organizationId}
                        squadId={selectedSquad.id}
                        squadName={selectedSquad.name}
                        squads={managedSquads}
                        isOrgAdmin={isOrgAdmin}
                    />
                ) : loading ? (
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">Carregando integrantes…</p>
                ) : rows.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-zinc-300 dark:border-white/15 bg-white dark:bg-zinc-900/70 px-4 py-10 text-center">
                        <p className="text-sm font-medium text-zinc-700 dark:text-zinc-200">Nenhum integrante nesta squad ainda.</p>
                        <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">Cadastre a primeira pessoa para começar.</p>
                        <button
                            type="button"
                            disabled={!selectedSquadId || busy}
                            onClick={() => setModal({ mode: 'create' })}
                            className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-3 py-2 text-xs font-semibold text-white hover:bg-violet-500 disabled:opacity-60"
                        >
                            <Plus size={14} /> Adicionar integrante
                        </button>
                    </div>
                ) : (
                    <div className="rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-900/70 p-4">
                        <div className="flex flex-wrap items-center gap-2">
                            <div className="relative min-w-[200px] flex-1 sm:max-w-[260px]">
                                <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
                                <input
                                    value={peopleSearch}
                                    onChange={(e) => setPeopleSearch(e.target.value)}
                                    placeholder="Buscar pessoa nesta squad…"
                                    className={`${inputClass} pl-9`}
                                    aria-label="Buscar pessoa nesta squad"
                                />
                            </div>
                            {(
                                [
                                    ['all', `Todas ${filterCounts.all}`],
                                    ['leaders', `Líderes ${filterCounts.leaders}`],
                                    ['unlinked', `Ficha não vinculada ${filterCounts.unlinked}`],
                                    ['noaccess', `Sem acesso ${filterCounts.noaccess}`],
                                ] as const
                            ).map(([value, label]) => (
                                <button
                                    key={value}
                                    type="button"
                                    aria-pressed={peopleFilter === value}
                                    onClick={() => setPeopleFilter(value)}
                                    className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${peopleFilter === value
                                        ? 'border-violet-600 bg-violet-600 text-white'
                                        : 'border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-950 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                                        }`}
                                >
                                    {label}
                                </button>
                            ))}
                        </div>

                        {filterCounts.unlinked > 0 && peopleFilter === 'unlinked' && (
                            <div className="mt-3 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
                                ⚠ <b>Ficha não vinculada:</b> a pessoa tem conta ou ficha, mas os dois ainda não estão
                                ligados. Lideranças sem ficha vinculada <b>não conseguem criar salas</b> de retrospectiva.
                                Quem tem ficha em outra squad aparece como "Ficha noutra squad" e não entra neste filtro.
                            </div>
                        )}

                        {visibleRows.length === 0 ? (
                            <div className="mt-3 rounded-lg border border-dashed border-zinc-300 dark:border-white/15 px-3 py-6 text-center text-[11px] text-zinc-400">
                                Nenhuma pessoa corresponde à busca/filtro atual.
                            </div>
                        ) : (
                            <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                                {visibleRows.map((row) => {
                                    const person = row.person;
                                    const statusBadge = person ? (STATUS_BADGE[person.status] ?? STATUS_BADGE.active) : null;
                                    const seniority = person?.seniority ?? row.access?.seniority ?? null;
                                    const jobTitle = person?.job_title ?? row.access?.job_title ?? 'Cargo não informado';
                                    const metaParts = [
                                        seniority ? (SENIORITY_LABEL[seniority] ?? seniority) : null,
                                        row.access?.squad_role === 'lead' ? 'Lead' : null,
                                        person?.badge_id ? `#${person.badge_id}` : null,
                                        formatDateBr(person?.hire_date ?? null),
                                    ].filter(Boolean);
                                    const stacks = (person?.primary_stack ?? row.access?.primary_stack ?? '')
                                        .split(',')
                                        .map((stack) => stack.trim())
                                        .filter(Boolean);
                                    return (
                                        <article
                                            key={row.key}
                                            className="group relative rounded-xl border border-zinc-200 bg-white p-5 space-y-3 dark:border-white/[0.08] dark:bg-zinc-900/90"
                                        >
                                            <div className="flex items-start justify-between gap-3">
                                                <div className="flex min-w-0 items-center gap-3">
                                                    <span className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-sm font-extrabold text-zinc-900 ${avatarColorOf(row.name)}`} aria-hidden="true">
                                                        {initials(row.name)}
                                                    </span>
                                                    <div className="min-w-0">
                                                        <h3 className="truncate text-sm font-bold text-zinc-900 dark:text-zinc-100">{row.name}</h3>
                                                        <p className="truncate text-xs text-zinc-500 dark:text-zinc-400">
                                                            {jobTitle} · {row.email}
                                                        </p>
                                                    </div>
                                                </div>
                                                <div className="relative flex shrink-0 items-center">
                                                    {statusBadge && (
                                                        <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold whitespace-nowrap ${statusBadge.className}`}>
                                                            {statusBadge.label}
                                                        </span>
                                                    )}
                                                    <div className="absolute top-1/2 right-0 flex -translate-y-1/2 items-center gap-1.5 opacity-100 transition-opacity duration-150 group-focus-within:pointer-events-auto group-focus-within:opacity-100 lg:pointer-events-none lg:opacity-0 lg:group-hover:pointer-events-auto lg:group-hover:opacity-100">
                                                        {person && (
                                                            <button type="button" disabled={busy} title="Visualizar Perfil" aria-label={`Visualizar perfil de ${row.name}`} className={hoverActionClass} onClick={() => onViewPerson?.(person, selectedSquad?.name ?? '')}>
                                                                <Eye size={15} />
                                                            </button>
                                                        )}
                                                        {person && (
                                                            <button type="button" disabled={busy} title="Editar Ficha" aria-label={`Editar ficha de ${row.name}`} className={hoverActionClass} onClick={() => setModal({ mode: 'edit', person })}>
                                                                <Pencil size={15} />
                                                            </button>
                                                        )}
                                                        {!person && row.access && !rowHasPersonElsewhere(row) && (
                                                            <button type="button" disabled={busy} title="Cadastrar Ficha" aria-label={`Cadastrar ficha de ${row.name}`} className={hoverActionClass} onClick={() => setModal({ mode: 'create', presetUserId: row.access?.user_id ?? null })}>
                                                                <Plus size={15} />
                                                            </button>
                                                        )}
                                                        {person?.user_id && !row.access && (
                                                            <button type="button" disabled={busy} title="Dar Acesso à Squad" aria-label={`Dar acesso de ${row.name} à squad`} className={hoverActionClass} onClick={() => grantAccess(person)}>
                                                                <UserCheck size={15} />
                                                            </button>
                                                        )}
                                                        {row.access && (
                                                            <button type="button" disabled={busy} title="Remover Acesso" aria-label={`Remover acesso de ${row.name} à squad`} className={hoverDangerClass} onClick={() => removeAccess(row)}>
                                                                <UserX size={15} />
                                                            </button>
                                                        )}
                                                        {person && (
                                                            <button type="button" disabled={busy} title="Excluir Ficha" aria-label={`Excluir ficha de ${row.name}`} className={hoverDangerClass} onClick={() => deletePerson(person)}>
                                                                <Trash2 size={15} />
                                                            </button>
                                                        )}
                                                    </div>
                                                </div>
                                            </div>

                                            <p className="text-xs text-zinc-600 dark:text-zinc-300">
                                                {metaParts.length > 0 ? metaParts.join(' · ') : 'Sem detalhes de senioridade/crachá'}
                                            </p>

                                            {stacks.length > 0 && (
                                                <div className="flex flex-wrap gap-1.5">
                                                    {stacks.map((stack) => (
                                                        <span key={stack} className="rounded-md bg-zinc-100 px-2 py-0.5 text-[10px] font-semibold uppercase text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                                                            {stack}
                                                        </span>
                                                    ))}
                                                </div>
                                            )}

                                            <div className="flex flex-wrap gap-1.5">
                                                {row.access ? (
                                                    row.access.squad_role === 'lead' ? (
                                                        <span className={chipLead}>Líder</span>
                                                    ) : (
                                                        <span className={chipMember}>Membro</span>
                                                    )
                                                ) : (
                                                    <span className={chipMuted}>Sem acesso</span>
                                                )}
                                                {person?.user_id ? (
                                                    <span className={chipOk}>Login vinculado</span>
                                                ) : rowHasPersonElsewhere(row) ? (
                                                    <span className={chipOtherSquad}>Ficha noutra squad ({row.personSquadName})</span>
                                                ) : person ? (
                                                    <span className={chipMuted}>Sem login</span>
                                                ) : (
                                                    <span className={chipWarn}>⚠ Ficha não vinculada</span>
                                                )}
                                            </div>
                                        </article>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                )}
            </div>

            {modal && selectedSquad && (
                <IntegranteFormModal
                    token={token}
                    organizationId={organizationId}
                    squadId={selectedSquad.id}
                    squadName={selectedSquad.name}
                    mode={modal.mode}
                    initialPerson={modal.mode === 'edit' ? modal.person : null}
                    presetUserId={modal.mode === 'create' ? modal.presetUserId ?? null : null}
                    members={orgMembers}
                    linkedUserIds={persons.flatMap((p) => (p.user_id ? [p.user_id] : []))}
                    onClose={() => setModal(null)}
                    onSaved={(message) => {
                        setModal(null);
                        setNotice(message);
                        void load();
                    }}
                />
            )}
        </section>
    );
}
