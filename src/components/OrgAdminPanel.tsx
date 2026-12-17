import { useEffect, useState } from 'react';
import { Archive, Check, ChevronDown, Copy, Mail, MoreHorizontal, Pencil, Plus, Search, Trash2, X } from 'lucide-react';

export interface OrgSummary {
    id: string;
    name: string;
    slug: string;
    role: string;
}

export interface SquadSummary {
    id: string;
    name: string;
    status: string;
    tribe_id: string | null;
    mission: string | null;
    my_role?: string | null;
    can_create_room?: boolean;
}

export interface TribeSummary {
    id: string;
    name: string;
    status: string;
}

export interface OrgMemberSummary {
    id: string;
    user_id: string;
    email: string;
    name: string;
    avatar: string;
    role: string;
    joined_at: string;
    job_title: string | null;
    seniority: string | null;
}

export interface SquadMemberAdminSummary {
    id: string;
    user_id: string;
    name: string;
    email: string;
    squad_role: string;
    job_title: string | null;
    seniority: string | null;
    person_squad_id?: string | null;
    person_squad_name?: string | null;
}

export interface PersonSummary {
    id: string;
    user_id: string | null;
    name: string;
    email: string;
    badge_id: string | null;
    job_title: string | null;
    seniority: string | null;
    primary_stack: string | null;
    hire_date: string | null;
    status: string;
}

const PERSON_STATUS_LABEL: Record<string, string> = {
    active: 'Ativa',
    on_leave: 'Em licença',
    terminated: 'Desligada',
};

interface OrgAdminPanelProps {
    token: string;
    organizations: OrgSummary[];
    organizationId: string;
    squads: SquadSummary[];
    tribes: TribeSummary[];
    onContextChanged: () => void;
    onClose: () => void;
    onSelectOrganization?: (id: string) => void;
}

/**
 * Painel de administração da organização (owner/admin): organizações, tribos,
 * squads (com a lista unificada de pessoas da squad), membros da organização e convites.
 * O convite é enviado por e-mail quando há remetente configurado (MAIL_*) e
 * sempre continua disponível como link copiável.
 */
export function OrgAdminPanel({
    token,
    organizations,
    organizationId,
    squads,
    tribes,
    onContextChanged,
    onClose,
    onSelectOrganization,
}: OrgAdminPanelProps) {
    const [newOrgName, setNewOrgName] = useState('');
    const [newSquadName, setNewSquadName] = useState('');
    const [newSquadTribeId, setNewSquadTribeId] = useState('');
    const [newSquadMission, setNewSquadMission] = useState('');
    const [newTribeName, setNewTribeName] = useState('');
    const [inviteEmail, setInviteEmail] = useState('');
    const [inviteSquadId, setInviteSquadId] = useState('');
    const [inviteLink, setInviteLink] = useState<string | null>(null);
    const [copied, setCopied] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(null);

    const [members, setMembers] = useState<OrgMemberSummary[]>([]);
    const [squadMembers, setSquadMembers] = useState<Record<string, SquadMemberAdminSummary[]>>({});
    const [persons, setPersons] = useState<Record<string, PersonSummary[]>>({});
    const [expandedSquadId, setExpandedSquadId] = useState<string | null>(null);
    const [addMemberUserId, setAddMemberUserId] = useState('');
    const [addMemberRole, setAddMemberRole] = useState('member');
    const [personName, setPersonName] = useState('');
    const [personEmail, setPersonEmail] = useState('');
    const [personJobTitle, setPersonJobTitle] = useState('');
    const [personSeniority, setPersonSeniority] = useState('');
    const [personUserId, setPersonUserId] = useState('');

    const [editingOrg, setEditingOrg] = useState(false);
    const [orgNameDraft, setOrgNameDraft] = useState('');
    const [editingTribeId, setEditingTribeId] = useState<string | null>(null);
    const [tribeNameDraft, setTribeNameDraft] = useState('');
    const [editingSquadId, setEditingSquadId] = useState<string | null>(null);
    const [squadNameDraft, setSquadNameDraft] = useState('');
    const [squadTribeDraft, setSquadTribeDraft] = useState('');
    const [squadMissionDraft, setSquadMissionDraft] = useState('');

    // Apresentação (Fase A — ux-organizacao): abas, seleção master–detail,
    // buscas/filtros, menus ⋯ e modais de criação sob demanda.
    const [activeTab, setActiveTab] = useState<'structure' | 'members' | 'invites'>('structure');
    const [selectedSquadId, setSelectedSquadId] = useState<string | null>(null);
    const [treeSearch, setTreeSearch] = useState('');
    const [peopleSearch, setPeopleSearch] = useState('');
    const [peopleFilter, setPeopleFilter] = useState<'all' | 'leaders' | 'unlinked' | 'noaccess'>('all');
    const [openMenu, setOpenMenu] = useState<string | null>(null);
    const [orgMenuOpen, setOrgMenuOpen] = useState(false);
    const [showNewOrg, setShowNewOrg] = useState(false);
    const [squadModalTribeId, setSquadModalTribeId] = useState<string | null>(null);
    const [showTribeModal, setShowTribeModal] = useState(false);
    const [showAddPersonModal, setShowAddPersonModal] = useState(false);
    const squadModalOpen = squadModalTribeId !== null;

    const authHeaders = {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
    };

    const request = async <T,>(path: string, init?: RequestInit): Promise<T> => {
        const res = await fetch(path, { headers: authHeaders, ...init });
        if (res.status === 204) return null as T;
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        if (!res.ok) throw new Error(data.error || 'A solicitação falhou.');
        return data as T;
    };

    const run = async (action: () => Promise<void>, fallback: string) => {
        setBusy(true);
        setError(null);
        setNotice(null);
        try {
            await action();
        } catch (err) {
            setError(err instanceof Error ? err.message : fallback);
        } finally {
            setBusy(false);
        }
    };

    const loadMembers = async () => {
        const data = await request<{ members: OrgMemberSummary[] }>(
            `/api/organizations/${organizationId}/members`,
        );
        setMembers(data.members ?? []);
    };

    const loadSquadDetails = async (squadId: string) => {
        const [membersData, personsData] = await Promise.all([
            request<{ members: SquadMemberAdminSummary[] }>(
                `/api/organizations/${organizationId}/squads/${squadId}/members`,
            ),
            request<{ persons: PersonSummary[] }>(
                `/api/organizations/${organizationId}/squads/${squadId}/persons`,
            ),
        ]);
        setSquadMembers((prev) => ({ ...prev, [squadId]: membersData.members ?? [] }));
        setPersons((prev) => ({ ...prev, [squadId]: personsData.persons ?? [] }));
    };

    useEffect(() => {
        void loadMembers().catch(() => setMembers([]));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [organizationId, token]);

    // Contadores da árvore de navegação e indicadores de saúde: carrega os
    // detalhes (membros + pessoas) de todas as squads não arquivadas.
    const squadIdsKey = squads.map((s) => `${s.id}:${s.status}`).join(',');
    useEffect(() => {
        const ids = squadIdsKey.split(',').filter(Boolean).map((pair) => pair.split(':')[0]);
        ids.forEach((id) => {
            void loadSquadDetails(id).catch(() => undefined);
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [organizationId, squadIdsKey]);

    // Mantém a seleção válida: primeira squad ativa quando a atual sai de cena.
    useEffect(() => {
        if (selectedSquadId && squads.some((s) => s.id === selectedSquadId)) return;
        const firstActive = squads.find((s) => s.status !== 'archived');
        setSelectedSquadId(firstActive ? firstActive.id : null);
    }, [squads, selectedSquadId]);

    const tribeNameById = new Map(tribes.map((t) => [t.id, t.name]));
    const currentOrg = organizations.find((o) => o.id === organizationId);

    const createOrganization = () =>
        run(async () => {
            await request('/api/organizations', {
                method: 'POST',
                body: JSON.stringify({ name: newOrgName.trim() }),
            });
            setNewOrgName('');
            setNotice('Organização criada. Ela já aparece no seletor acima.');
            onContextChanged();
        }, 'Não foi possível criar a organização.');

    const renameCurrentOrganization = () =>
        run(async () => {
            const name = orgNameDraft.trim();
            if (!name) throw new Error('Informe o nome da organização.');
            await request(`/api/organizations/${organizationId}`, {
                method: 'PATCH',
                body: JSON.stringify({ name }),
            });
            setEditingOrg(false);
            setNotice('Organização renomeada.');
            onContextChanged();
        }, 'Não foi possível renomear a organização.');

    const createTribe = () =>
        run(async () => {
            await request(`/api/organizations/${organizationId}/tribes`, {
                method: 'POST',
                body: JSON.stringify({ name: newTribeName.trim() }),
            });
            setNewTribeName('');
            setShowTribeModal(false);
            setNotice('Tribo criada.');
            onContextChanged();
        }, 'Não foi possível criar a tribo.');

    const renameTribe = (tribe: TribeSummary) =>
        run(async () => {
            const name = tribeNameDraft.trim();
            if (!name) throw new Error('Informe o nome da tribo.');
            await request(`/api/organizations/${organizationId}/tribes/${tribe.id}`, {
                method: 'PATCH',
                body: JSON.stringify({ name }),
            });
            setEditingTribeId(null);
            setNotice(`Tribo renomeada para "${name}".`);
            onContextChanged();
        }, 'Não foi possível renomear a tribo.');

    const archiveTribe = (tribe: TribeSummary) =>
        run(async () => {
            if (!window.confirm(`Arquivar a tribo "${tribe.name}"? As squads dela continuam ativas, apenas sem tribo.`)) return;
            await request(`/api/organizations/${organizationId}/tribes/${tribe.id}/archive`, { method: 'POST' });
            setNotice(`Tribo "${tribe.name}" arquivada.`);
            onContextChanged();
        }, 'Não foi possível arquivar a tribo.');

    const createSquad = () =>
        run(async () => {
            await request(`/api/organizations/${organizationId}/squads`, {
                method: 'POST',
                body: JSON.stringify({
                    name: newSquadName.trim(),
                    tribeId: newSquadTribeId || null,
                    mission: newSquadMission.trim() || null,
                }),
            });
            setNewSquadName('');
            setSquadModalTribeId(null);
            setNewSquadMission('');
            setNotice('Squad criada.');
            onContextChanged();
        }, 'Não foi possível criar a squad.');

    const saveSquadEdit = (squad: SquadSummary) =>
        run(async () => {
            const name = squadNameDraft.trim();
            if (!name) throw new Error('Informe o nome da squad.');
            await request(`/api/organizations/${organizationId}/squads/${squad.id}`, {
                method: 'PATCH',
                body: JSON.stringify({
                    name,
                    tribeId: squadTribeDraft || null,
                    mission: squadMissionDraft.trim() || null,
                }),
            });
            setEditingSquadId(null);
            setNotice(`Squad renomeada para "${name}".`);
            onContextChanged();
        }, 'Não foi possível atualizar a squad.');

    const archiveSquad = (squad: SquadSummary) =>
        run(async () => {
            if (!window.confirm(`Arquivar a squad "${squad.name}"? As retrospectivas dela continuam guardadas.`)) return;
            await request(`/api/organizations/${organizationId}/squads/${squad.id}/archive`, { method: 'POST' });
            setNotice(`Squad "${squad.name}" arquivada.`);
            onContextChanged();
        }, 'Não foi possível arquivar a squad.');

    const changeMemberRole = (member: OrgMemberSummary, role: string) =>
        run(async () => {
            await request(`/api/organizations/${organizationId}/members/${member.user_id}`, {
                method: 'PATCH',
                body: JSON.stringify({ role }),
            });
            await loadMembers();
            setNotice(`Papel de ${member.name} atualizado.`);
            onContextChanged();
        }, 'Não foi possível alterar o papel do membro.');

    const removeOrganizationMember = (member: OrgMemberSummary) =>
        run(async () => {
            if (!window.confirm(`Remover ${member.name} (${member.email}) da organização? O acesso é revogado, mas o histórico é preservado.`)) return;
            await request(`/api/organizations/${organizationId}/members/${member.user_id}`, { method: 'DELETE' });
            await loadMembers();
            setNotice(`${member.name} removido(a) da organização.`);
            onContextChanged();
        }, 'Não foi possível remover o membro.');

    const toggleSquad = (squad: SquadSummary) => {
        if (expandedSquadId === squad.id) {
            setExpandedSquadId(null);
            return;
        }
        setExpandedSquadId(squad.id);
        setAddMemberUserId('');
        setPersonUserId('');
        void run(() => loadSquadDetails(squad.id), 'Não foi possível carregar os detalhes da squad.');
    };

    const addSquadMember = (squad: SquadSummary) =>
        run(async () => {
            if (!addMemberUserId) throw new Error('Escolha um membro da organização.');
            await request(`/api/organizations/${organizationId}/squads/${squad.id}/members`, {
                method: 'POST',
                body: JSON.stringify({ userId: addMemberUserId, squadRole: addMemberRole }),
            });
            setAddMemberUserId('');
            await loadSquadDetails(squad.id);
            setNotice('Membro adicionado à squad.');
        }, 'Não foi possível adicionar o membro à squad.');

    const removeSquadMember = (squad: SquadSummary, member: SquadMemberAdminSummary) =>
        run(async () => {
            if (!window.confirm(`Remover ${member.name} da squad "${squad.name}"?`)) return;
            await request(
                `/api/organizations/${organizationId}/squads/${squad.id}/members/${member.user_id}`,
                { method: 'DELETE' },
            );
            await loadSquadDetails(squad.id);
            setNotice(`${member.name} removido(a) da squad.`);
        }, 'Não foi possível remover o membro da squad.');

    // Pessoa já cadastrada e com conta vinculada, mas ainda sem acesso à squad:
    // concede o acesso (papel inicial membro) sem novo cadastro.
    const grantSquadAccess = (squad: SquadSummary, person: PersonSummary) =>
        run(async () => {
            if (!person.user_id) throw new Error('Esta pessoa ainda não tem conta vinculada.');
            await request(`/api/organizations/${organizationId}/squads/${squad.id}/members`, {
                method: 'POST',
                body: JSON.stringify({ userId: person.user_id, squadRole: 'member' }),
            });
            await loadSquadDetails(squad.id);
            setNotice(`Acesso de ${person.name} à squad concedido.`);
        }, 'Não foi possível conceder acesso à squad.');

    // Ao escolher uma conta existente, preenche nome/e-mail (e cargo/senioridade,
    // se a conta já tiver ficha de Pessoa vinculada) a partir dos dados da conta.
    // Os campos continuam editáveis; sem seleção, o cadastro segue manual.
    const handlePersonUserChange = (userId: string) => {
        setPersonUserId(userId);
        if (!userId) return;
        const member = members.find((m) => m.user_id === userId);
        if (!member) return;
        setPersonName(member.name);
        setPersonEmail(member.email);
        if (member.job_title) setPersonJobTitle(member.job_title);
        if (member.seniority) setPersonSeniority(member.seniority);
    };

    const createPerson = (squad: SquadSummary) =>
        run(async () => {
            await request(`/api/organizations/${organizationId}/squads/${squad.id}/persons`, {
                method: 'POST',
                body: JSON.stringify({
                    name: personName.trim(),
                    email: personEmail.trim(),
                    userId: personUserId || null,
                    jobTitle: personJobTitle.trim() || null,
                    seniority: personSeniority || null,
                }),
            });
            setPersonName('');
            setPersonEmail('');
            setPersonJobTitle('');
            setPersonSeniority('');
            setPersonUserId('');
            await loadSquadDetails(squad.id);
            setNotice('Pessoa cadastrada na squad.');
        }, 'Não foi possível cadastrar a pessoa.');

    const changePersonStatus = (squad: SquadSummary, person: PersonSummary, status: string) =>
        run(async () => {
            await request(`/api/organizations/${organizationId}/squads/${squad.id}/persons/${person.id}`, {
                method: 'PATCH',
                body: JSON.stringify({ status }),
            });
            await loadSquadDetails(squad.id);
            setNotice(`Status de ${person.name} atualizado.`);
        }, 'Não foi possível atualizar o status da pessoa.');

    const createInvite = () =>
        run(async () => {
            const data = await request<{ token?: string; emailDelivered?: boolean }>(
                `/api/organizations/${organizationId}/invitations`,
                {
                    method: 'POST',
                    body: JSON.stringify({
                        email: inviteEmail.trim(),
                        squadId: inviteSquadId || null,
                        squadRole: inviteSquadId ? 'member' : null,
                    }),
                },
            );
            if (!data.token) throw new Error('Não foi possível criar o convite.');
            setInviteLink(`${window.location.origin}/?invite=${data.token}`);
            setInviteEmail('');
            setCopied(false);
            setNotice(
                data.emailDelivered
                    ? 'Convite criado e enviado por e-mail. O link abaixo também funciona.'
                    : 'Convite criado. Copie o link e envie para a pessoa convidada.',
            );
        }, 'Não foi possível criar o convite.');

    const inputClass =
        'w-full px-3 py-2 text-xs rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-zinc-400/40';
    const buttonClass =
        'px-3 py-2 rounded-lg border border-zinc-200 dark:border-white/10 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-60';
    const rowClass =
        'text-xs rounded-lg border border-zinc-200 dark:border-white/10 px-3 py-2';
    const labelClass = 'block text-[11px] font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400 mb-1.5';

    // ── Derivações da apresentação (master–detail) ──────────────────────────
    interface UnifiedRow {
        key: string;
        person: PersonSummary | null;
        access: SquadMemberAdminSummary | null;
        memberOnly: SquadMemberAdminSummary | null;
        linked: boolean;
        hasPersonElsewhere: boolean;
        unlinkedAccess: boolean;
        noAccess: boolean;
    }
    const activeTribes = tribes.filter((t) => t.status !== 'archived');
    const activeSquads = squads.filter((s) => s.status !== 'archived');
    const archivedSquads = squads.filter((s) => s.status === 'archived');
    const selectedSquad = squads.find((s) => s.id === selectedSquadId) ?? null;
    const squadLeadsOf = (squadId: string) =>
        (squadMembers[squadId] ?? []).filter((m) => m.squad_role === 'lead');
    const squadDetailsLoaded = (squadId: string) => squadMembers[squadId] !== undefined;
    const squadsWithoutLead = activeSquads.filter(
        (s) => squadDetailsLoaded(s.id) && squadLeadsOf(s.id).length === 0,
    );
    const allPersonsLoaded = Object.values(persons).flat();
    const semLoginCount = allPersonsLoaded.filter((p) => !p.user_id).length;
    const linkedLeaderUserIds = new Set<string>();
    activeSquads.forEach((squad) => {
        const leadIds = new Set(squadLeadsOf(squad.id).map((m) => m.user_id));
        (persons[squad.id] ?? []).forEach((p) => {
            if (p.user_id && leadIds.has(p.user_id)) linkedLeaderUserIds.add(p.user_id);
        });
    });

    const buildUnifiedRows = (squad: SquadSummary): UnifiedRow[] => {
        const personList = persons[squad.id] ?? [];
        const memberList = squadMembers[squad.id] ?? [];
        const memberByUserId = new Map(memberList.map((m) => [m.user_id, m]));
        const memberByEmail = new Map(memberList.map((m) => [m.email.toLowerCase(), m]));
        const matchedMemberIds = new Set<string>();
        const personRows: UnifiedRow[] = personList.map((person) => {
            const access =
                (person.user_id ? memberByUserId.get(person.user_id) : undefined) ??
                memberByEmail.get(person.email.toLowerCase()) ??
                null;
            if (access) matchedMemberIds.add(access.id);
            const linked = Boolean(person.user_id);
            const hasPersonElsewhere = Boolean(
                (access?.person_squad_id && access.person_squad_id !== squad.id) ||
                (access &&
                    Object.entries(persons).some(
                        ([otherSquadId, list]) =>
                            otherSquadId !== squad.id && list.some((p) => p.user_id === access.user_id),
                    )),
            );
            return {
                key: `p:${person.id}`,
                person,
                access,
                memberOnly: null,
                linked,
                hasPersonElsewhere,
                unlinkedAccess: Boolean(access && !linked && !hasPersonElsewhere),
                noAccess: Boolean(linked && !access),
            };
        });
        const memberOnlyRows: UnifiedRow[] = memberList
            .filter((m) => !matchedMemberIds.has(m.id))
            .map((member) => {
                const hasPersonElsewhere = Boolean(
                    (member.person_squad_id && member.person_squad_id !== squad.id) ||
                    Object.entries(persons).some(
                        ([otherSquadId, list]) =>
                            otherSquadId !== squad.id && list.some((p) => p.user_id === member.user_id),
                    ),
                );
                return {
                    key: `m:${member.id}`,
                    person: null,
                    access: member,
                    memberOnly: member,
                    linked: false,
                    hasPersonElsewhere,
                    unlinkedAccess: !hasPersonElsewhere,
                    noAccess: false,
                };
            });
        return [...personRows, ...memberOnlyRows];
    };

    const selectedRows: UnifiedRow[] = selectedSquad ? buildUnifiedRows(selectedSquad) : [];
    const peopleQuery = peopleSearch.trim().toLowerCase();
    const visibleRows = selectedRows.filter((row) => {
        const name = row.person?.name ?? row.access?.name ?? '';
        const email = row.person?.email ?? row.access?.email ?? '';
        if (peopleQuery && !`${name} ${email}`.toLowerCase().includes(peopleQuery)) return false;
        if (peopleFilter === 'leaders') return row.access?.squad_role === 'lead';
        if (peopleFilter === 'unlinked') return row.unlinkedAccess;
        if (peopleFilter === 'noaccess') return row.noAccess;
        return true;
    });
    const filterCounts = {
        all: selectedRows.length,
        leaders: selectedRows.filter((r) => r.access?.squad_role === 'lead').length,
        unlinked: selectedRows.filter((r) => r.unlinkedAccess).length,
        noaccess: selectedRows.filter((r) => r.noAccess).length,
    };

    const treeQuery = treeSearch.trim().toLowerCase();
    const squadMatchesTree = (squad: SquadSummary) =>
        !treeQuery || squad.name.toLowerCase().includes(treeQuery);
    const tribeVisible = (tribe: TribeSummary) =>
        !treeQuery ||
        tribe.name.toLowerCase().includes(treeQuery) ||
        squads.some((s) => s.tribe_id === tribe.id && squadMatchesTree(s));

    const toggleMenu = (key: string) => setOpenMenu((prev) => (prev === key ? null : key));
    const initialsOf = (name: string) =>
        name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? '').join('') || '?';
    const avatarPalette = ['bg-emerald-300', 'bg-sky-300', 'bg-amber-300', 'bg-rose-300', 'bg-violet-300', 'bg-teal-300'];
    const avatarColorOf = (name: string) => avatarPalette[(name.length + (name.charCodeAt(0) || 0)) % avatarPalette.length];

    const chipBase = 'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold whitespace-nowrap';
    const chipLead = `${chipBase} border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300`;
    const chipMember = `${chipBase} border-zinc-300 dark:border-white/15 bg-zinc-100 dark:bg-white/5 text-zinc-600 dark:text-zinc-300`;
    const chipOk = `${chipBase} border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-300`;
    const chipWarn = `${chipBase} border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-200`;
    const chipOtherSquad = `${chipBase} border-violet-500/40 bg-violet-500/10 text-violet-700 dark:text-violet-300`;
    const chipMuted = `${chipBase} border-dashed border-zinc-300 dark:border-white/20 text-zinc-500 dark:text-zinc-400`;
    const menuClass =
        'absolute right-0 top-full z-30 mt-1 min-w-[190px] rounded-lg border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-900 shadow-xl p-1';
    const menuItemClass =
        'flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-60';
    const kebabButtonClass =
        'inline-flex items-center justify-center rounded-lg p-1.5 text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-800 dark:hover:text-zinc-100 disabled:opacity-60';
    const statChipClass =
        'inline-flex items-center gap-1.5 rounded-full border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-950 px-3 py-1.5 text-xs text-zinc-600 dark:text-zinc-300';
    const tabButtonClass = (active: boolean) =>
        `px-3.5 py-2 rounded-t-lg text-xs font-semibold border border-b-0 -mb-px ${active
            ? 'border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-50'
            : 'border-transparent text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-100'
        }`;

    const roleLabel = (role: string) => (role === 'owner' ? 'Owner' : role === 'admin' ? 'Admin' : 'Membro');

    return (
        <section className="relative rounded-xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-zinc-900/90">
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
                    <h3 className="text-base font-bold text-zinc-900 dark:text-zinc-50">Organização</h3>
                    <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                        Estrutura, squads e pessoas — apenas owner/admin veem este painel. Convites são links
                        únicos com validade de 7 dias.
                    </p>
                </div>
                <div className="ml-auto flex flex-wrap items-center gap-2">
                    <div className="relative">
                        <button
                            type="button"
                            disabled={busy}
                            onClick={() => setOrgMenuOpen((v) => !v)}
                            className="inline-flex items-center gap-2 rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-xs font-medium text-zinc-800 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                            aria-haspopup="menu"
                            aria-expanded={orgMenuOpen}
                        >
                            <span className="max-w-[200px] truncate">{currentOrg?.name ?? organizationId}</span>
                            {currentOrg && (
                                <span className="rounded-full bg-indigo-500/15 px-2 py-0.5 text-[10px] font-bold text-indigo-600 dark:text-indigo-300">
                                    {roleLabel(currentOrg.role)}
                                </span>
                            )}
                            <ChevronDown size={13} />
                        </button>
                        {orgMenuOpen && (
                            <div className={`${menuClass} z-40 min-w-[230px]`} role="menu">
                                <p className="px-2.5 pb-1 pt-1.5 text-[10px] font-bold uppercase tracking-wide text-zinc-400">
                                    Organizações das quais você participa
                                </p>
                                {organizations.map((org) => (
                                    <button
                                        key={org.id}
                                        type="button"
                                        disabled={busy || org.id === organizationId}
                                        className={menuItemClass}
                                        onClick={() => {
                                            setOrgMenuOpen(false);
                                            if (org.id !== organizationId) onSelectOrganization?.(org.id);
                                        }}
                                    >
                                        <span className="flex-1 truncate text-left">{org.name}</span>
                                        <span className="text-[10px] text-zinc-400">{roleLabel(org.role)}</span>
                                        {org.id === organizationId && <span className="text-[10px] text-zinc-400">(atual)</span>}
                                    </button>
                                ))}
                                <div className="my-1 border-t border-zinc-200 dark:border-white/10" />
                                <button
                                    type="button"
                                    className={menuItemClass}
                                    onClick={() => {
                                        setOrgMenuOpen(false);
                                        if (currentOrg) setOrgNameDraft(currentOrg.name);
                                        setEditingOrg(true);
                                    }}
                                >
                                    <Pencil size={12} /> Renomear organização atual
                                </button>
                                <button
                                    type="button"
                                    className={menuItemClass}
                                    onClick={() => {
                                        setOrgMenuOpen(false);
                                        setShowNewOrg((v) => !v);
                                    }}
                                >
                                    <Plus size={12} /> Nova organização
                                </button>
                            </div>
                        )}
                    </div>
                    <button
                        type="button"
                        disabled={busy}
                        className={buttonClass}
                        onClick={() => {
                            setNewSquadTribeId('');
                            setSquadModalTribeId('');
                        }}
                    >
                        <Plus size={14} /> Nova squad
                    </button>
                    <button
                        type="button"
                        disabled={busy}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-3 py-2 text-xs font-semibold text-white hover:bg-violet-500 disabled:opacity-60"
                        onClick={() => setActiveTab('invites')}
                    >
                        <Mail size={14} /> Convidar pessoa
                    </button>
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="Fechar painel da organização"
                        className="rounded-lg border border-zinc-200 dark:border-white/10 p-2 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                    >
                        <X size={14} />
                    </button>
                </div>
            </div>

            {/* Nova organização / renomear (sob demanda) */}
            {showNewOrg && (
                <div className="mx-5 mb-3 flex flex-wrap items-end gap-2 rounded-lg border border-dashed border-zinc-300 dark:border-white/15 bg-zinc-50 dark:bg-zinc-950 px-3 py-2.5">
                    <label className="block min-w-[220px] flex-1">
                        <span className={labelClass}>Nome da nova organização <span className="text-rose-500">*</span></span>
                        <input value={newOrgName} onChange={(e) => setNewOrgName(e.target.value)} placeholder="Ex.: Minha empresa" className={inputClass} />
                    </label>
                    <button
                        type="button"
                        disabled={busy || !newOrgName.trim()}
                        className={buttonClass}
                        onClick={() => void createOrganization().then(() => setShowNewOrg(false))}
                    >
                        <Plus size={14} /> Criar organização
                    </button>
                    <button type="button" disabled={busy} className={buttonClass} onClick={() => setShowNewOrg(false)}>
                        Cancelar
                    </button>
                </div>
            )}
            {editingOrg && currentOrg && (
                <div className="mx-5 mb-3 flex flex-wrap items-end gap-2 rounded-lg border border-dashed border-zinc-300 dark:border-white/15 bg-zinc-50 dark:bg-zinc-950 px-3 py-2.5">
                    <label className="block min-w-[220px] flex-1">
                        <span className={labelClass}>Novo nome da organização</span>
                        <input value={orgNameDraft} onChange={(e) => setOrgNameDraft(e.target.value)} className={inputClass} aria-label="Novo nome da organização" />
                    </label>
                    <button type="button" disabled={busy || !orgNameDraft.trim()} className={buttonClass} onClick={() => void renameCurrentOrganization()}>
                        <Check size={14} /> Salvar
                    </button>
                    <button type="button" disabled={busy} className={buttonClass} onClick={() => setEditingOrg(false)}>
                        Cancelar
                    </button>
                </div>
            )}

            {/* Indicadores de saúde */}
            <div className="flex flex-wrap items-center gap-2 px-5 pb-3">
                <span className={statChipClass}>🧭 <b className="text-zinc-900 dark:text-zinc-50">{activeTribes.length}</b> {activeTribes.length === 1 ? 'tribo' : 'tribos'}</span>
                <span className={statChipClass}>👥 <b className="text-zinc-900 dark:text-zinc-50">{activeSquads.length}</b> {activeSquads.length === 1 ? 'squad' : 'squads'}</span>
                <span className={statChipClass}>🧑 <b className="text-zinc-900 dark:text-zinc-50">{allPersonsLoaded.length}</b> pessoas cadastradas</span>
                <span className={statChipClass}>⭐ <b className="text-zinc-900 dark:text-zinc-50">{linkedLeaderUserIds.size}</b> líderes com ficha vinculada</span>
                {semLoginCount > 0 && (
                    <button
                        type="button"
                        className={`${statChipClass} border-amber-500/40 bg-amber-500/10 font-semibold text-amber-700 dark:text-amber-200 hover:brightness-125`}
                        onClick={() => {
                            const target = activeSquads.find((s) => (persons[s.id] ?? []).some((p) => !p.user_id));
                            if (target) setSelectedSquadId(target.id);
                            setActiveTab('structure');
                            setPeopleFilter('unlinked');
                        }}
                    >
                        ⚠ {semLoginCount} {semLoginCount === 1 ? 'pessoa sem' : 'pessoas sem'} login vinculado
                    </button>
                )}
                {squadsWithoutLead.length > 0 && (
                    <button
                        type="button"
                        className={`${statChipClass} border-rose-500/40 bg-rose-500/10 font-semibold text-rose-700 dark:text-rose-200 hover:brightness-125`}
                        onClick={() => {
                            setSelectedSquadId(squadsWithoutLead[0].id);
                            setActiveTab('structure');
                        }}
                    >
                        ⚠ {squadsWithoutLead.length} {squadsWithoutLead.length === 1 ? 'squad sem' : 'squads sem'} líder ativo
                    </button>
                )}
            </div>

            {/* Abas */}
            <div className="flex items-end gap-1 px-5" role="tablist" aria-label="Seções da organização">
                <button type="button" role="tab" aria-selected={activeTab === 'structure'} className={tabButtonClass(activeTab === 'structure')} onClick={() => setActiveTab('structure')}>
                    Squads e pessoas
                </button>
                <button type="button" role="tab" aria-selected={activeTab === 'members'} className={tabButtonClass(activeTab === 'members')} onClick={() => setActiveTab('members')}>
                    Membros da organização <span className="font-normal text-zinc-400">({members.length})</span>
                </button>
                <button type="button" role="tab" aria-selected={activeTab === 'invites'} className={tabButtonClass(activeTab === 'invites')} onClick={() => setActiveTab('invites')}>
                    Convites
                </button>
            </div>

            <div className="border-t border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-950/60 p-5">
                {error && (
                    <div role="alert" className="mb-4 rounded-lg border border-rose-500/30 bg-rose-500/10 p-2.5 text-xs text-rose-600 dark:text-rose-300">
                        {error}
                    </div>
                )}
                {notice && (
                    <div role="status" className="mb-4 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-2.5 text-xs text-emerald-700 dark:text-emerald-300">
                        {notice}
                    </div>
                )}

                {activeTab === 'structure' && (
                    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[300px_1fr]">
                        {/* Árvore: tribos → squads */}
                        <aside className="space-y-3">
                            <div className="relative">
                                <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
                                <input
                                    value={treeSearch}
                                    onChange={(e) => setTreeSearch(e.target.value)}
                                    placeholder="Buscar squad ou tribo…"
                                    className={`${inputClass} pl-9`}
                                    aria-label="Buscar squad ou tribo"
                                />
                            </div>

                            {activeTribes.filter(tribeVisible).map((tribe) => {
                                const tribeSquads = activeSquads.filter((s) => s.tribe_id === tribe.id && squadMatchesTree(s));
                                const menuKey = `tribe:${tribe.id}`;
                                return (
                                    <div key={tribe.id}>
                                        {editingTribeId === tribe.id ? (
                                            <div className="flex items-center gap-1.5 px-1 py-1">
                                                <input value={tribeNameDraft} onChange={(e) => setTribeNameDraft(e.target.value)} className={inputClass} aria-label="Novo nome da tribo" />
                                                <button type="button" disabled={busy || !tribeNameDraft.trim()} className={buttonClass} onClick={() => void renameTribe(tribe)}>
                                                    <Check size={13} /> Salvar
                                                </button>
                                                <button type="button" disabled={busy} className={buttonClass} onClick={() => setEditingTribeId(null)}>
                                                    Cancelar
                                                </button>
                                            </div>
                                        ) : (
                                            <div className="flex items-center gap-1 px-1 py-1">
                                                <span className="text-[11px] font-bold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
                                                    {tribe.name}
                                                </span>
                                                <span className="text-[10px] text-zinc-400">({tribeSquads.length})</span>
                                                <span className="ml-auto flex items-center">
                                                    <button
                                                        type="button"
                                                        disabled={busy}
                                                        aria-label={`Nova squad na tribo ${tribe.name}`}
                                                        title="Nova squad nesta tribo"
                                                        className="inline-flex items-center rounded-md p-1 text-violet-600 dark:text-violet-300 hover:bg-violet-500/10 disabled:opacity-60"
                                                        onClick={() => {
                                                            setNewSquadTribeId(tribe.id);
                                                            setSquadModalTribeId(tribe.id);
                                                        }}
                                                    >
                                                        <Plus size={15} />
                                                    </button>
                                                    <span className="relative">
                                                        <button type="button" disabled={busy} aria-label={`Opções da tribo ${tribe.name}`} className={kebabButtonClass} onClick={() => toggleMenu(menuKey)}>
                                                            <MoreHorizontal size={15} />
                                                        </button>
                                                        {openMenu === menuKey && (
                                                            <span className={menuClass} role="menu">
                                                                <button
                                                                    type="button"
                                                                    className={menuItemClass}
                                                                    onClick={() => {
                                                                        setOpenMenu(null);
                                                                        setTribeNameDraft(tribe.name);
                                                                        setEditingTribeId(tribe.id);
                                                                    }}
                                                                >
                                                                    <Pencil size={12} /> Renomear tribo
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    className={`${menuItemClass} text-rose-600 dark:text-rose-300`}
                                                                    onClick={() => {
                                                                        setOpenMenu(null);
                                                                        void archiveTribe(tribe);
                                                                    }}
                                                                >
                                                                    <Archive size={12} /> Arquivar tribo
                                                                </button>
                                                            </span>
                                                        )}
                                                    </span>
                                                </span>
                                            </div>
                                        )}
                                        <div className="space-y-1">
                                            {tribeSquads.length === 0 ? (
                                                <p className="px-2 py-1 text-[11px] text-zinc-400">Nenhuma squad nesta tribo.</p>
                                            ) : (
                                                tribeSquads.map((squad) => {
                                                    const memberCount = (squadMembers[squad.id] ?? []).length;
                                                    const personCount = (persons[squad.id] ?? []).length;
                                                    const isSelected = squad.id === selectedSquadId;
                                                    return (
                                                        <button
                                                            key={squad.id}
                                                            type="button"
                                                            onClick={() => {
                                                                setSelectedSquadId(squad.id);
                                                                setPeopleSearch('');
                                                                setPeopleFilter('all');
                                                            }}
                                                            className={`block w-full rounded-lg border px-3 py-2 text-left ${isSelected
                                                                    ? 'border-violet-500/50 bg-violet-500/10'
                                                                    : 'border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-900/70 hover:border-zinc-300 dark:hover:border-white/20'
                                                                }`}
                                                        >
                                                            <span className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-zinc-900 dark:text-zinc-50">
                                                                {squad.name}
                                                                {squadDetailsLoaded(squad.id) && squadLeadsOf(squad.id).length === 0 && (
                                                                    <span className="rounded-full border border-rose-500/40 bg-rose-500/10 px-1.5 py-px text-[9px] font-bold text-rose-600 dark:text-rose-300">
                                                                        Sem líder ativo
                                                                    </span>
                                                                )}
                                                            </span>
                                                            <span className="mt-0.5 block text-[11px] text-zinc-500 dark:text-zinc-400">
                                                                {personCount} {personCount === 1 ? 'pessoa' : 'pessoas'} · {memberCount} com acesso
                                                                {squadLeadsOf(squad.id).length > 0 ? ` · ${squadLeadsOf(squad.id).length} líderes` : ''}
                                                            </span>
                                                        </button>
                                                    );
                                                })
                                            )}
                                        </div>
                                    </div>
                                );
                            })}

                            {(() => {
                                const noTribe = activeSquads.filter((s) => !s.tribe_id && squadMatchesTree(s));
                                if (noTribe.length === 0) return null;
                                return (
                                    <div>
                                        <p className="px-1 py-1 text-[11px] font-bold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
                                            Sem tribo <span className="font-normal text-zinc-400">({noTribe.length})</span>
                                        </p>
                                        <div className="space-y-1">
                                            {noTribe.map((squad) => (
                                                <button
                                                    key={squad.id}
                                                    type="button"
                                                    onClick={() => setSelectedSquadId(squad.id)}
                                                    className={`block w-full rounded-lg border px-3 py-2 text-left text-xs font-semibold ${squad.id === selectedSquadId
                                                            ? 'border-violet-500/50 bg-violet-500/10 text-zinc-900 dark:text-zinc-50'
                                                            : 'border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-900/70 text-zinc-800 dark:text-zinc-100'
                                                        }`}
                                                >
                                                    {squad.name}
                                                    {squadDetailsLoaded(squad.id) && squadLeadsOf(squad.id).length === 0 && (
                                                        <span className="ml-1.5 rounded-full border border-rose-500/40 bg-rose-500/10 px-1.5 py-px text-[9px] font-bold text-rose-600 dark:text-rose-300">Sem líder ativo</span>
                                                    )}
                                                    <span className="mt-0.5 block text-[11px] font-normal text-zinc-500 dark:text-zinc-400">
                                                        {(persons[squad.id] ?? []).length} pessoas · {(squadMembers[squad.id] ?? []).length} com acesso
                                                    </span>
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                );
                            })()}

                            {archivedSquads.length > 0 && (
                                <div>
                                    <p className="px-1 py-1 text-[11px] font-bold uppercase tracking-wide text-zinc-400">Arquivadas ({archivedSquads.length})</p>
                                    <div className="space-y-1">
                                        {archivedSquads.filter(squadMatchesTree).map((squad) => (
                                            <button
                                                key={squad.id}
                                                type="button"
                                                onClick={() => setSelectedSquadId(squad.id)}
                                                className={`block w-full rounded-lg border border-dashed border-zinc-200 dark:border-white/10 px-3 py-1.5 text-left text-xs ${squad.id === selectedSquadId
                                                        ? 'text-zinc-900 dark:text-zinc-50'
                                                        : 'text-zinc-500 dark:text-zinc-400'
                                                    }`}
                                            >
                                                {squad.name} <span className="text-zinc-400">(arquivada)</span>
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {squads.length === 0 && (
                                <div className="rounded-lg border border-dashed border-zinc-300 dark:border-white/15 px-3 py-4 text-center">
                                    <p className="text-xs text-zinc-500 dark:text-zinc-400">Nenhuma squad ainda.</p>
                                    <button
                                        type="button"
                                        disabled={busy}
                                        className={`${buttonClass} mt-2`}
                                        onClick={() => {
                                            setNewSquadTribeId('');
                                            setSquadModalTribeId('');
                                        }}
                                    >
                                        <Plus size={13} /> Criar a primeira squad
                                    </button>
                                </div>
                            )}

                            <div className="border-t border-dashed border-zinc-200 dark:border-white/10 pt-3">
                                <button type="button" disabled={busy} className={`${buttonClass} w-full justify-center`} onClick={() => setShowTribeModal(true)}>
                                    <Plus size={13} /> Nova tribo
                                </button>
                            </div>
                        </aside>

                        {/* Detalhe da squad selecionada */}
                        <div className="min-w-0">
                            {!selectedSquad ? (
                                <div className="rounded-xl border border-dashed border-zinc-300 dark:border-white/15 bg-white dark:bg-zinc-900/70 px-4 py-10 text-center">
                                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                                        Selecione uma squad na estrutura para ver suas pessoas.
                                    </p>
                                </div>
                            ) : (
                                <div className="rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-900/70 p-4">
                                    <div className="flex flex-wrap items-start gap-2">
                                        <div className="min-w-0">
                                            <h4 className="flex flex-wrap items-center gap-2 text-sm font-bold text-zinc-900 dark:text-zinc-50">
                                                {selectedSquad.name}
                                                {selectedSquad.tribe_id && tribeNameById.get(selectedSquad.tribe_id) && (
                                                    <span className="rounded-full border border-violet-500/40 bg-violet-500/10 px-2 py-0.5 text-[10px] font-bold text-violet-700 dark:text-violet-300">
                                                        Tribo: {tribeNameById.get(selectedSquad.tribe_id)}
                                                    </span>
                                                )}
                                                {selectedSquad.status === 'archived' && <span className={chipMuted}>Arquivada</span>}
                                            </h4>
                                            <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                                                {selectedSquad.mission || 'Sem missão definida'} · {squadLeadsOf(selectedSquad.id).length} líderes ·{' '}
                                                {(squadMembers[selectedSquad.id] ?? []).length} pessoas com acesso
                                            </p>
                                        </div>
                                        {selectedSquad.status !== 'archived' && (
                                            <div className="ml-auto flex items-center gap-2">
                                                <button
                                                    type="button"
                                                    disabled={busy}
                                                    className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-3 py-2 text-xs font-semibold text-white hover:bg-violet-500 disabled:opacity-60"
                                                    onClick={() => {
                                                        setAddMemberUserId('');
                                                        setPersonUserId('');
                                                        setShowAddPersonModal(true);
                                                    }}
                                                >
                                                    <Plus size={14} /> Adicionar pessoa
                                                </button>
                                                <span className="relative">
                                                    <button type="button" disabled={busy} aria-label="Opções da squad" className={kebabButtonClass} onClick={() => toggleMenu('squad-detail')}>
                                                        <MoreHorizontal size={16} />
                                                    </button>
                                                    {openMenu === 'squad-detail' && (
                                                        <span className={menuClass} role="menu">
                                                            <button
                                                                type="button"
                                                                className={menuItemClass}
                                                                onClick={() => {
                                                                    setOpenMenu(null);
                                                                    setSquadNameDraft(selectedSquad.name);
                                                                    setSquadTribeDraft(selectedSquad.tribe_id ?? '');
                                                                    setSquadMissionDraft(selectedSquad.mission ?? '');
                                                                    setEditingSquadId(selectedSquad.id);
                                                                }}
                                                            >
                                                                <Pencil size={12} /> Editar squad
                                                            </button>
                                                            <button
                                                                type="button"
                                                                className={`${menuItemClass} text-rose-600 dark:text-rose-300`}
                                                                onClick={() => {
                                                                    setOpenMenu(null);
                                                                    void archiveSquad(selectedSquad);
                                                                }}
                                                            >
                                                                <Archive size={12} /> Arquivar squad
                                                            </button>
                                                        </span>
                                                    )}
                                                </span>
                                            </div>
                                        )}
                                    </div>

                                    {editingSquadId === selectedSquad.id && (
                                        <div className="mt-3 flex flex-wrap gap-2 rounded-lg bg-zinc-50 dark:bg-zinc-950 px-3 py-2.5">
                                            <input value={squadNameDraft} onChange={(e) => setSquadNameDraft(e.target.value)} className={inputClass} aria-label="Novo nome da squad" />
                                            <select value={squadTribeDraft} onChange={(e) => setSquadTribeDraft(e.target.value)} className={inputClass} aria-label="Tribo da squad">
                                                <option value="">Sem tribo</option>
                                                {activeTribes.map((tribe) => (
                                                    <option key={tribe.id} value={tribe.id}>{tribe.name}</option>
                                                ))}
                                            </select>
                                            <input value={squadMissionDraft} onChange={(e) => setSquadMissionDraft(e.target.value)} placeholder="Missão da squad" className={inputClass} aria-label="Missão da squad" />
                                            <button type="button" disabled={busy || !squadNameDraft.trim()} className={buttonClass} onClick={() => void saveSquadEdit(selectedSquad)}>
                                                <Check size={14} /> Salvar
                                            </button>
                                            <button type="button" disabled={busy} className={buttonClass} onClick={() => setEditingSquadId(null)}>
                                                Cancelar
                                            </button>
                                        </div>
                                    )}

                                    {selectedSquad.status === 'archived' ? (
                                        <p className="mt-4 rounded-lg border border-dashed border-zinc-300 dark:border-white/15 px-3 py-3 text-xs text-zinc-500 dark:text-zinc-400">
                                            Esta squad está arquivada. Suas retrospectivas continuam guardadas, mas ela não
                                            aceita novas pessoas nem salas.
                                        </p>
                                    ) : (
                                        <>
                                            <div className="mt-4 flex flex-wrap items-center gap-2">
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
                                                    ⚠ <b>Ficha não vinculada:</b> a pessoa tem conta ou ficha, mas os dois ainda
                                                    não estão ligados. Lideranças sem ficha vinculada <b>não conseguem criar
                                                        salas</b> de retrospectiva.
                                                </div>
                                            )}

                                            <div className="mt-3 overflow-x-auto">
                                                <table className="w-full min-w-[560px] text-left text-xs">
                                                    <thead>
                                                        <tr className="border-b border-zinc-200 dark:border-white/10 text-[10px] uppercase tracking-wide text-zinc-400">
                                                            <th className="px-2 py-2 font-bold">Pessoa</th>
                                                            <th className="px-2 py-2 font-bold">Acesso à squad</th>
                                                            <th className="px-2 py-2 font-bold">Login / ficha</th>
                                                            <th className="px-2 py-2 font-bold">Status</th>
                                                            <th className="px-2 py-2" aria-label="Ações" />
                                                        </tr>
                                                    </thead>
                                                    <tbody>
                                                        {visibleRows.map((row) => {
                                                            const displayName = row.person?.name ?? row.access?.name ?? '—';
                                                            const displayEmail = row.person?.email ?? row.access?.email ?? '';
                                                            const jobInfo = row.person?.job_title ?? row.access?.job_title ?? null;
                                                            const menuKey = `row:${row.key}`;
                                                            return (
                                                                <tr key={row.key} className="border-b border-zinc-100 dark:border-white/5 hover:bg-zinc-50 dark:hover:bg-white/[0.02]">
                                                                    <td className="px-2 py-2">
                                                                        <span className="flex items-center gap-2.5">
                                                                            <span className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[10px] font-extrabold text-zinc-900 ${avatarColorOf(displayName)}`}>
                                                                                {initialsOf(displayName)}
                                                                            </span>
                                                                            <span className="min-w-0">
                                                                                <span className="block truncate font-semibold text-zinc-900 dark:text-zinc-50">{displayName}</span>
                                                                                <span className="block truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                                                                                    {displayEmail}{jobInfo ? ` · ${jobInfo}` : ''}
                                                                                </span>
                                                                            </span>
                                                                        </span>
                                                                    </td>
                                                                    <td className="px-2 py-2">
                                                                        {row.access ? (
                                                                            row.access.squad_role === 'lead' ? (
                                                                                <span className={chipLead}>Líder</span>
                                                                            ) : (
                                                                                <span className={chipMember}>Membro</span>
                                                                            )
                                                                        ) : (
                                                                            <span className={chipMuted}>Sem acesso</span>
                                                                        )}
                                                                    </td>
                                                                    <td className="px-2 py-2">
                                                                        {row.linked ? (
                                                                            <span className={chipOk}>Login vinculado</span>
                                                                        ) : row.hasPersonElsewhere ? (
                                                                            <span className={chipOtherSquad}>
                                                                                Ficha noutra squad{row.access?.person_squad_name ? ` (${row.access.person_squad_name})` : ''}
                                                                            </span>
                                                                        ) : row.access ? (
                                                                            <span className={chipWarn}>⚠ Ficha não vinculada</span>
                                                                        ) : (
                                                                            <span className={chipMuted}>Sem login</span>
                                                                        )}
                                                                    </td>
                                                                    <td className="px-2 py-2">
                                                                        {row.person ? (
                                                                            <span className={chipMember}>{PERSON_STATUS_LABEL[row.person.status] ?? row.person.status}</span>
                                                                        ) : (
                                                                            <span className="text-zinc-400">—</span>
                                                                        )}
                                                                    </td>
                                                                    <td className="px-2 py-2 text-right">
                                                                        <span className="relative inline-block">
                                                                            <button type="button" disabled={busy} aria-label={`Ações de ${displayName}`} className={kebabButtonClass} onClick={() => toggleMenu(menuKey)}>
                                                                                <MoreHorizontal size={15} />
                                                                            </button>
                                                                            {openMenu === menuKey && (
                                                                                <span className={`${menuClass} text-left`} role="menu">
                                                                                    {row.access && (
                                                                                        <button
                                                                                            type="button"
                                                                                            className={`${menuItemClass} text-rose-600 dark:text-rose-300`}
                                                                                            onClick={() => {
                                                                                                setOpenMenu(null);
                                                                                                void removeSquadMember(selectedSquad, row.access!);
                                                                                            }}
                                                                                        >
                                                                                            <Trash2 size={12} /> Remover acesso
                                                                                        </button>
                                                                                    )}
                                                                                    {!row.access && row.person?.user_id && (
                                                                                        <button
                                                                                            type="button"
                                                                                            className={menuItemClass}
                                                                                            onClick={() => {
                                                                                                setOpenMenu(null);
                                                                                                void grantSquadAccess(selectedSquad, row.person!);
                                                                                            }}
                                                                                        >
                                                                                            <Plus size={12} /> Dar acesso à squad
                                                                                        </button>
                                                                                    )}
                                                                                    {row.person && (
                                                                                        <span className="block px-2.5 py-1.5">
                                                                                            <span className={labelClass}>Status da ficha</span>
                                                                                            <select
                                                                                                value={row.person.status}
                                                                                                disabled={busy}
                                                                                                aria-label={`Status de ${displayName}`}
                                                                                                onChange={(e) => {
                                                                                                    setOpenMenu(null);
                                                                                                    void changePersonStatus(selectedSquad, row.person!, e.target.value);
                                                                                                }}
                                                                                                className="w-full rounded-md border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-950 px-2 py-1.5 text-xs text-zinc-900 dark:text-zinc-100"
                                                                                            >
                                                                                                <option value="active">{PERSON_STATUS_LABEL.active}</option>
                                                                                                <option value="on_leave">{PERSON_STATUS_LABEL.on_leave}</option>
                                                                                                <option value="terminated">{PERSON_STATUS_LABEL.terminated}</option>
                                                                                            </select>
                                                                                        </span>
                                                                                    )}
                                                                                    {!row.access && !row.person?.user_id && (
                                                                                        <span className="block px-2.5 py-1.5 text-[11px] text-zinc-400">
                                                                                            Sem login: vincule a conta no cadastro para dar acesso.
                                                                                        </span>
                                                                                    )}
                                                                                </span>
                                                                            )}
                                                                        </span>
                                                                    </td>
                                                                </tr>
                                                            );
                                                        })}
                                                        {visibleRows.length === 0 && (
                                                            <tr>
                                                                <td colSpan={5} className="px-2 py-6 text-center text-[11px] text-zinc-400">
                                                                    {selectedRows.length === 0
                                                                        ? 'Nenhuma pessoa nesta squad ainda. Use "Adicionar pessoa" para cadastrar.'
                                                                        : 'Nenhuma pessoa corresponde à busca/filtro atual.'}
                                                                </td>
                                                            </tr>
                                                        )}
                                                    </tbody>
                                                </table>
                                            </div>
                                        </>
                                    )}
                                </div>
                            )}
                        </div>
                    </div>
                )}

                {activeTab === 'members' && (
                    <div className="space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                            <h4 className="text-xs font-bold text-zinc-900 dark:text-zinc-50">Membros da organização</h4>
                            <span className="text-[11px] text-zinc-400">Contas com acesso à organização. O acesso à squad de cada pessoa é gerido na aba "Squads e pessoas".</span>
                            <button type="button" disabled={busy} className="ml-auto inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-3 py-2 text-xs font-semibold text-white hover:bg-violet-500 disabled:opacity-60" onClick={() => setActiveTab('invites')}>
                                <Mail size={14} /> Convidar pessoa
                            </button>
                        </div>
                        {members.length === 0 ? (
                            <p className="text-xs text-zinc-500 dark:text-zinc-400">Nenhum membro carregado.</p>
                        ) : (
                            <ul className="space-y-1.5">
                                {members.map((member) => {
                                    const menuKey = `member:${member.id}`;
                                    return (
                                        <li key={member.id} className="flex items-center gap-3 rounded-lg border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-900/70 px-3 py-2 text-xs">
                                            <span className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[10px] font-extrabold text-zinc-900 ${avatarColorOf(member.name)}`}>
                                                {initialsOf(member.name)}
                                            </span>
                                            <span className="min-w-0 flex-1">
                                                <span className="block truncate font-semibold text-zinc-900 dark:text-zinc-50">{member.name}</span>
                                                <span className="block truncate text-[11px] text-zinc-500 dark:text-zinc-400">{member.email}</span>
                                            </span>
                                            {member.role === 'owner' ? (
                                                <span className={chipMember}>Owner</span>
                                            ) : (
                                                <select
                                                    value={member.role}
                                                    disabled={busy}
                                                    aria-label={`Papel de ${member.name}`}
                                                    onChange={(e) => void changeMemberRole(member, e.target.value)}
                                                    className="rounded-md border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-950 px-2 py-1.5 text-xs text-zinc-900 dark:text-zinc-100"
                                                >
                                                    <option value="admin">Admin</option>
                                                    <option value="member">Membro</option>
                                                </select>
                                            )}
                                            {member.role !== 'owner' && (
                                                <span className="relative">
                                                    <button type="button" disabled={busy} aria-label={`Opções de ${member.name}`} className={kebabButtonClass} onClick={() => toggleMenu(menuKey)}>
                                                        <MoreHorizontal size={15} />
                                                    </button>
                                                    {openMenu === menuKey && (
                                                        <span className={menuClass} role="menu">
                                                            <button
                                                                type="button"
                                                                className={`${menuItemClass} text-rose-600 dark:text-rose-300`}
                                                                onClick={() => {
                                                                    setOpenMenu(null);
                                                                    void removeOrganizationMember(member);
                                                                }}
                                                            >
                                                                <Trash2 size={12} /> Remover da organização
                                                            </button>
                                                        </span>
                                                    )}
                                                </span>
                                            )}
                                        </li>
                                    );
                                })}
                            </ul>
                        )}
                    </div>
                )}

                {activeTab === 'invites' && (
                    <div className="space-y-2">
                        <h4 className="text-xs font-bold text-zinc-900 dark:text-zinc-50">Convidar por e-mail</h4>
                        <p className="text-[11px] text-zinc-400">
                            O convite é um link único com validade de 7 dias. Se o e-mail da organização estiver
                            configurado, ele também é enviado automaticamente.
                        </p>
                        <div className="grid grid-cols-1 gap-2 md:grid-cols-[1fr_auto_auto]">
                            <label className="block flex-1">
                                <span className={labelClass}>E-mail corporativo <span className="text-rose-500">*</span></span>
                                <input type="email" value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} placeholder="pessoa@empresa.com.br" className={inputClass} />
                            </label>
                            <div className="flex-1">
                                <span className={labelClass}>Squad do convite</span>
                                <select value={inviteSquadId} onChange={(e) => setInviteSquadId(e.target.value)} className={inputClass} aria-label="Squad do convite">
                                    <option value="">Sem squad inicial</option>
                                    {activeSquads.map((squad) => (
                                        <option key={squad.id} value={squad.id}>{squad.name}</option>
                                    ))}
                                </select>
                            </div>
                            <button type="button" disabled={busy || !inviteEmail.trim()} onClick={() => void createInvite()} className={`${buttonClass} self-end`}>
                                <Mail size={14} /> Criar convite
                            </button>
                        </div>
                        {inviteLink && (
                            <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2">
                                <span className="flex-1 truncate font-mono text-[11px] text-emerald-800 dark:text-emerald-200">{inviteLink}</span>
                                <button
                                    type="button"
                                    className={buttonClass}
                                    onClick={() => {
                                        void navigator.clipboard?.writeText(inviteLink).catch(() => undefined);
                                        setCopied(true);
                                    }}
                                >
                                    {copied ? <Check size={14} /> : <Copy size={14} />}
                                    {copied ? 'Copiado' : 'Copiar link'}
                                </button>
                            </div>
                        )}
                    </div>
                )}
            </div>

            {/* Modal: nova squad */}
            {squadModalOpen && (
                <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-label="Nova squad">
                    <div className="w-full max-w-md rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-900 p-5 shadow-2xl">
                        <h4 className="text-sm font-bold text-zinc-900 dark:text-zinc-50">Nova squad nesta organização</h4>
                        <div className="mt-4 space-y-3">
                            <label className="block">
                                <span className={labelClass}>Nome da squad <span className="text-rose-500">*</span></span>
                                <input autoFocus value={newSquadName} onChange={(e) => setNewSquadName(e.target.value)} placeholder="Ex.: Checkout" className={inputClass} />
                            </label>
                            <label className="block">
                                <span className={labelClass}>Tribo</span>
                                <select value={newSquadTribeId} onChange={(e) => setNewSquadTribeId(e.target.value)} className={inputClass} aria-label="Tribo da nova squad">
                                    <option value="">Sem tribo</option>
                                    {activeTribes.map((tribe) => (
                                        <option key={tribe.id} value={tribe.id}>{tribe.name}</option>
                                    ))}
                                </select>
                            </label>
                            <label className="block">
                                <span className={labelClass}>Missão da squad</span>
                                <input value={newSquadMission} onChange={(e) => setNewSquadMission(e.target.value)} placeholder="Missão da squad (opcional)" className={inputClass} />
                            </label>
                        </div>
                        <div className="mt-5 flex justify-end gap-2">
                            <button type="button" disabled={busy} className={buttonClass} onClick={() => setSquadModalTribeId(null)}>
                                Cancelar
                            </button>
                            <button type="button" disabled={busy || !newSquadName.trim()} className={buttonClass} onClick={() => void createSquad()}>
                                <Plus size={14} /> Criar squad
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Modal: nova tribo */}
            {showTribeModal && (
                <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-label="Nova tribo">
                    <div className="w-full max-w-sm rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-900 p-5 shadow-2xl">
                        <h4 className="text-sm font-bold text-zinc-900 dark:text-zinc-50">Nova tribo</h4>
                        <label className="mt-4 block">
                            <span className={labelClass}>Nome da tribo <span className="text-rose-500">*</span></span>
                            <input autoFocus value={newTribeName} onChange={(e) => setNewTribeName(e.target.value)} placeholder="Ex.: Plataforma" className={inputClass} />
                        </label>
                        <div className="mt-5 flex justify-end gap-2">
                            <button type="button" disabled={busy} className={buttonClass} onClick={() => setShowTribeModal(false)}>
                                Cancelar
                            </button>
                            <button type="button" disabled={busy || !newTribeName.trim()} className={buttonClass} onClick={() => void createTribe()}>
                                <Plus size={14} /> Criar tribo
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Modal: adicionar pessoa (conta existente ou cadastro novo) */}
            {showAddPersonModal && selectedSquad && (
                <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-label={`Adicionar pessoa à squad ${selectedSquad.name}`}>
                    <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-900 p-5 shadow-2xl">
                        <div className="flex items-start justify-between gap-3">
                            <div>
                                <h4 className="text-sm font-bold text-zinc-900 dark:text-zinc-50">Adicionar pessoa — {selectedSquad.name}</h4>
                                <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                                    Já tem conta na organização? Adicione direto. Senão, cadastre a ficha (com ou sem login).
                                </p>
                            </div>
                            <button type="button" aria-label="Fechar" className={kebabButtonClass} onClick={() => setShowAddPersonModal(false)}>
                                <X size={15} />
                            </button>
                        </div>

                        <div className="mt-4 space-y-1.5">
                            <p className="text-[11px] font-bold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">Quem já tem conta na organização</p>
                            <div className="flex flex-wrap gap-2">
                                <select value={addMemberUserId} onChange={(e) => setAddMemberUserId(e.target.value)} className={inputClass} aria-label="Membro da organização para adicionar">
                                    <option value="">Selecionar membro…</option>
                                    {members
                                        .filter((m) => !(squadMembers[selectedSquad.id] ?? []).some((sm) => sm.user_id === m.user_id))
                                        .map((m) => (
                                            <option key={m.user_id} value={m.user_id}>{m.name} ({m.email})</option>
                                        ))}
                                </select>
                                <select value={addMemberRole} onChange={(e) => setAddMemberRole(e.target.value)} className={inputClass} aria-label="Papel na squad">
                                    <option value="member">Membro</option>
                                    <option value="lead">Líder</option>
                                </select>
                                <button
                                    type="button"
                                    disabled={busy || !addMemberUserId}
                                    className={buttonClass}
                                    onClick={() => void addSquadMember(selectedSquad).then(() => setShowAddPersonModal(false))}
                                >
                                    <Plus size={14} /> Adicionar
                                </button>
                            </div>
                        </div>

                        <div className="my-4 border-t border-zinc-200 dark:border-white/10" />

                        <div className="space-y-2">
                            <p className="text-[11px] font-bold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">Cadastrar pessoa (com ou sem login)</p>
                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                <label className="block">
                                    <span className={labelClass}>Nome completo <span className="text-rose-500">*</span></span>
                                    <input value={personName} onChange={(e) => setPersonName(e.target.value)} placeholder="Nome da pessoa" className={inputClass} />
                                </label>
                                <label className="block">
                                    <span className={labelClass}>E-mail corporativo <span className="text-rose-500">*</span></span>
                                    <input type="email" value={personEmail} onChange={(e) => setPersonEmail(e.target.value)} placeholder="pessoa@empresa.com.br" className={inputClass} />
                                </label>
                                <label className="block">
                                    <span className={labelClass}>Cargo</span>
                                    <input value={personJobTitle} onChange={(e) => setPersonJobTitle(e.target.value)} placeholder="Cargo (opcional)" className={inputClass} />
                                </label>
                                <div>
                                    <span className={labelClass}>Senioridade</span>
                                    <select value={personSeniority} onChange={(e) => setPersonSeniority(e.target.value)} className={inputClass} aria-label="Senioridade">
                                        <option value="">Senioridade…</option>
                                        <option value="junior">Júnior</option>
                                        <option value="mid">Pleno</option>
                                        <option value="senior">Sênior</option>
                                        <option value="staff">Staff</option>
                                    </select>
                                </div>
                            </div>
                            <div>
                                <span className={labelClass}>Vincular conta existente</span>
                                <select value={personUserId} onChange={(e) => handlePersonUserChange(e.target.value)} className={inputClass} aria-label="Vincular conta existente (opcional)">
                                    <option value="">Sem vínculo de conta (cadastro sem login)</option>
                                    {members
                                        .filter((m) => !(persons[selectedSquad.id] ?? []).some((p) => p.user_id === m.user_id))
                                        .map((m) => (
                                            <option key={m.user_id} value={m.user_id}>{m.name} ({m.email}) — já tem conta</option>
                                        ))}
                                </select>
                            </div>
                            <button
                                type="button"
                                disabled={busy || !personName.trim() || !personEmail.trim()}
                                className={buttonClass}
                                onClick={() => void createPerson(selectedSquad).then(() => setShowAddPersonModal(false))}
                            >
                                <Plus size={14} /> Cadastrar pessoa
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </section>
    );
}
