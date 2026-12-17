import { useEffect, useState } from 'react';
import { Archive, Check, ChevronDown, Copy, Mail, Pencil, Plus, Trash2, X } from 'lucide-react';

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

    return (
        <section className="rounded-xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-zinc-900/90 p-5 space-y-5">
            <div className="flex items-start justify-between gap-3">
                <div>
                    <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">Organização e squads</h3>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                        Apenas owner/admin veem este painel. Convites são links únicos com validade de 7 dias.
                    </p>
                </div>
                <button type="button" onClick={onClose} aria-label="Fechar painel da organização" className="p-1.5 rounded-lg border border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800">
                    <X size={14} />
                </button>
            </div>

            {error && (
                <div role="alert" className="p-2.5 rounded-lg border border-rose-500/30 bg-rose-500/10 text-xs text-rose-600 dark:text-rose-300">
                    {error}
                </div>
            )}
            {notice && (
                <div role="status" className="p-2.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-xs text-emerald-700 dark:text-emerald-300">
                    {notice}
                </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                    <h4 className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">Nova organização</h4>
                    <div className="flex gap-2">
                        <label className="block flex-1">
                            <span className={labelClass}>Nome da organização <span className="text-rose-500">*</span></span>
                            <input value={newOrgName} onChange={(e) => setNewOrgName(e.target.value)} placeholder="Ex.: Minha empresa" className={inputClass} />
                        </label>
                        <button type="button" disabled={busy || !newOrgName.trim()} onClick={() => void createOrganization()} className={buttonClass}>
                            <Plus size={14} /> Criar
                        </button>
                    </div>
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                        Você participa de {organizations.length} {organizations.length === 1 ? 'organização' : 'organizações'}.
                    </p>
                </div>

                <div className="space-y-2">
                    <h4 className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">Nova squad nesta organização</h4>
                    <div className="flex gap-2">
                        <label className="block flex-1">
                            <span className={labelClass}>Nome da squad <span className="text-rose-500">*</span></span>
                            <input value={newSquadName} onChange={(e) => setNewSquadName(e.target.value)} placeholder="Ex.: Checkout" className={inputClass} />
                        </label>
                        <div className="flex-1"><span className={labelClass}>Tribo</span><select value={newSquadTribeId} onChange={(e) => setNewSquadTribeId(e.target.value)} className={inputClass} aria-label="Tribo da nova squad">
                            <option value="">Sem tribo</option>
                            {tribes.map((tribe) => (
                                <option key={tribe.id} value={tribe.id}>{tribe.name}</option>
                            ))}
                        </select></div>
                        <button type="button" disabled={busy || !newSquadName.trim()} onClick={() => void createSquad()} className={buttonClass}>
                            <Plus size={14} /> Criar
                        </button>
                    </div>
                    <label className="block flex-1">
                        <span className={labelClass}>Missão da squad</span>
                        <input value={newSquadMission} onChange={(e) => setNewSquadMission(e.target.value)} placeholder="Missão da squad (opcional)" className={inputClass} />
                    </label>
                </div>
            </div>

            <div className="space-y-2">
                <h4 className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">Organizações das quais você participa</h4>
                {organizations.length === 0 ? (
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">Nenhuma organização ainda.</p>
                ) : (
                    <ul className="space-y-1.5">
                        {organizations.map((org) => {
                            const isCurrent = org.id === organizationId;
                            return (
                                <li key={org.id} className={`flex items-center justify-between gap-3 ${rowClass}`}>
                                    <span className="font-medium text-zinc-800 dark:text-zinc-200 truncate">
                                        {org.name}
                                        {isCurrent ? <span className="text-zinc-400 font-normal"> (atual)</span> : null}
                                    </span>
                                    <span className="flex items-center gap-2 whitespace-nowrap">
                                        <span className="text-zinc-500 dark:text-zinc-400">
                                            {org.role === 'owner' ? 'Owner' : org.role === 'admin' ? 'Admin' : 'Membro'}
                                        </span>
                                        {isCurrent && !editingOrg && (
                                            <button
                                                type="button"
                                                disabled={busy}
                                                aria-label="Renomear organização atual"
                                                className="inline-flex items-center gap-1 text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white"
                                                onClick={() => {
                                                    setOrgNameDraft(org.name);
                                                    setEditingOrg(true);
                                                }}
                                            >
                                                <Pencil size={13} /> Renomear
                                            </button>
                                        )}
                                    </span>
                                </li>
                            );
                        })}
                    </ul>
                )}
                {editingOrg && currentOrg && (
                    <div className="flex gap-2">
                        <input value={orgNameDraft} onChange={(e) => setOrgNameDraft(e.target.value)} placeholder="Novo nome da organização" className={inputClass} />
                        <button type="button" disabled={busy || !orgNameDraft.trim()} onClick={() => void renameCurrentOrganization()} className={buttonClass}>
                            <Check size={14} /> Salvar
                        </button>
                        <button type="button" disabled={busy} onClick={() => setEditingOrg(false)} className={buttonClass}>
                            Cancelar
                        </button>
                    </div>
                )}
            </div>

            <div className="space-y-2">
                <h4 className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">Tribos</h4>
                <div className="flex gap-2 max-w-md">
                    <label className="block flex-1">
                        <span className={labelClass}>Nome da tribo <span className="text-rose-500">*</span></span>
                        <input value={newTribeName} onChange={(e) => setNewTribeName(e.target.value)} placeholder="Ex.: Plataforma" className={inputClass} />
                    </label>
                    <button type="button" disabled={busy || !newTribeName.trim()} onClick={() => void createTribe()} className={buttonClass}>
                        <Plus size={14} /> Criar
                    </button>
                </div>
                {tribes.length === 0 ? (
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">Nenhuma tribo ainda. Squads sem tribo são válidas.</p>
                ) : (
                    <ul className="space-y-1.5">
                        {tribes.map((tribe) => (
                            <li key={tribe.id} className={`flex items-center justify-between gap-3 ${rowClass}`}>
                                {editingTribeId === tribe.id ? (
                                    <span className="flex gap-2 flex-1">
                                        <input value={tribeNameDraft} onChange={(e) => setTribeNameDraft(e.target.value)} className={inputClass} aria-label="Novo nome da tribo" />
                                        <button type="button" disabled={busy || !tribeNameDraft.trim()} onClick={() => void renameTribe(tribe)} className={buttonClass}>
                                            <Check size={14} /> Salvar
                                        </button>
                                        <button type="button" disabled={busy} onClick={() => setEditingTribeId(null)} className={buttonClass}>
                                            Cancelar
                                        </button>
                                    </span>
                                ) : (
                                    <>
                                        <span className="font-medium text-zinc-800 dark:text-zinc-200 truncate">{tribe.name}</span>
                                        <span className="flex items-center gap-3 whitespace-nowrap">
                                            <button
                                                type="button"
                                                disabled={busy}
                                                className="inline-flex items-center gap-1 text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white"
                                                onClick={() => {
                                                    setTribeNameDraft(tribe.name);
                                                    setEditingTribeId(tribe.id);
                                                }}
                                            >
                                                <Pencil size={13} /> Renomear
                                            </button>
                                            <button type="button" disabled={busy} onClick={() => void archiveTribe(tribe)} className="inline-flex items-center gap-1 text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white">
                                                <Archive size={13} /> Arquivar
                                            </button>
                                        </span>
                                    </>
                                )}
                            </li>
                        ))}
                    </ul>
                )}
            </div>

            <div className="space-y-2">
                <h4 className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">Squads</h4>
                {squads.length === 0 ? (
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">Nenhuma squad ainda.</p>
                ) : (
                    <ul className="space-y-1.5">
                        {squads.map((squad) => {
                            const isArchived = squad.status === 'archived';
                            const isExpanded = expandedSquadId === squad.id;
                            const squadMemberList = squadMembers[squad.id] ?? [];
                            const personList = persons[squad.id] ?? [];
                            const addableMembers = members.filter(
                                (m) => !squadMemberList.some((sm) => sm.user_id === m.user_id),
                            );
                            // Lista unificada: Pessoas (cadastro) cruzadas com membros
                            // da squad (contas com acesso), casadas por user_id.
                            const squadMemberByUserId = new Map(squadMemberList.map((sm) => [sm.user_id, sm]));
                            const personsWithAccountOnly = squadMemberList.filter(
                                (sm) => !personList.some((p) => p.user_id === sm.user_id),
                            );
                            return (
                                <li key={squad.id} className={rowClass}>
                                    <div className="flex items-center justify-between gap-3">
                                        <span className="font-medium text-zinc-800 dark:text-zinc-200">
                                            {squad.name}
                                            {isArchived ? <span className="text-zinc-400 font-normal"> (arquivada)</span> : null}
                                            {squad.tribe_id && tribeNameById.get(squad.tribe_id)
                                                ? <span className="text-zinc-400 font-normal"> · {tribeNameById.get(squad.tribe_id)}</span>
                                                : null}
                                            {squad.mission ? <span className="block text-[11px] font-normal text-zinc-500 dark:text-zinc-400">{squad.mission}</span> : null}
                                        </span>
                                        {!isArchived && (
                                            <span className="flex items-center gap-3 whitespace-nowrap">
                                                <button
                                                    type="button"
                                                    disabled={busy}
                                                    className="inline-flex items-center gap-1 text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white"
                                                    onClick={() => {
                                                        setSquadNameDraft(squad.name);
                                                        setSquadTribeDraft(squad.tribe_id ?? '');
                                                        setSquadMissionDraft(squad.mission ?? '');
                                                        setEditingSquadId(squad.id);
                                                    }}
                                                >
                                                    <Pencil size={13} /> Editar
                                                </button>
                                                <button type="button" disabled={busy} onClick={() => toggleSquad(squad)} className="inline-flex items-center gap-1 text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white">
                                                    <ChevronDown size={13} /> {isExpanded ? 'Fechar' : 'Membros e pessoas'}
                                                </button>
                                                <button type="button" disabled={busy} onClick={() => void archiveSquad(squad)} className="inline-flex items-center gap-1 text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white">
                                                    <Archive size={13} /> Arquivar
                                                </button>
                                            </span>
                                        )}
                                    </div>

                                    {editingSquadId === squad.id && (
                                        <div className="mt-2 flex flex-wrap gap-2">
                                            <input value={squadNameDraft} onChange={(e) => setSquadNameDraft(e.target.value)} className={inputClass} aria-label="Novo nome da squad" />
                                            <select value={squadTribeDraft} onChange={(e) => setSquadTribeDraft(e.target.value)} className={inputClass} aria-label="Tribo da squad">
                                                <option value="">Sem tribo</option>
                                                {tribes.map((tribe) => (
                                                    <option key={tribe.id} value={tribe.id}>{tribe.name}</option>
                                                ))}
                                            </select>
                                            <input value={squadMissionDraft} onChange={(e) => setSquadMissionDraft(e.target.value)} placeholder="Missão da squad" className={inputClass} aria-label="Missão da squad" />
                                            <button type="button" disabled={busy || !squadNameDraft.trim()} onClick={() => void saveSquadEdit(squad)} className={buttonClass}>
                                                <Check size={14} /> Salvar
                                            </button>
                                            <button type="button" disabled={busy} onClick={() => setEditingSquadId(null)} className={buttonClass}>
                                                Cancelar
                                            </button>
                                        </div>
                                    )}

                                    {isExpanded && !isArchived && (
                                        <div className="mt-3 space-y-3 border-t border-zinc-200 dark:border-white/10 pt-3">
                                            <div className="space-y-1.5">
                                                <p className="text-[11px] font-semibold text-zinc-600 dark:text-zinc-300">Pessoas da squad</p>
                                                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                                                    Uma lista só: quem tem conta aparece com acesso à squad; quem foi cadastrado sem login fica como pessoa da squad até vincular a conta.
                                                </p>
                                                {personList.length === 0 && personsWithAccountOnly.length === 0 ? (
                                                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400">Nenhuma pessoa nesta squad ainda.</p>
                                                ) : (
                                                    <ul className="space-y-1">
                                                        {personList.map((person) => {
                                                            const access = person.user_id ? squadMemberByUserId.get(person.user_id) : undefined;
                                                            return (
                                                                <li key={person.id} className="flex items-center justify-between gap-3 text-[11px] text-zinc-700 dark:text-zinc-300">
                                                                    <span className="truncate">
                                                                        {person.name}{' '}
                                                                        <span className="text-zinc-400">
                                                                            · {person.email}
                                                                            {person.job_title ? ` · ${person.job_title}` : ''}
                                                                            {' · '}
                                                                            {access
                                                                                ? access.squad_role === 'lead' ? 'Com acesso · Líder' : 'Com acesso · Membro'
                                                                                : person.user_id ? 'Tem conta, sem acesso à squad' : 'Sem login'}
                                                                        </span>
                                                                    </span>
                                                                    <span className="flex items-center gap-2 whitespace-nowrap">
                                                                        {access ? (
                                                                            <button type="button" disabled={busy} aria-label={`Remover acesso de ${person.name} à squad`} onClick={() => void removeSquadMember(squad, access)} className="inline-flex items-center gap-1 text-zinc-600 dark:text-zinc-300 hover:text-rose-600">
                                                                                <Trash2 size={12} /> Remover acesso
                                                                            </button>
                                                                        ) : person.user_id ? (
                                                                            <button type="button" disabled={busy} aria-label={`Dar acesso de ${person.name} à squad`} onClick={() => void grantSquadAccess(squad, person)} className="inline-flex items-center gap-1 text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white">
                                                                                <Plus size={12} /> Dar acesso
                                                                            </button>
                                                                        ) : null}
                                                                        <select
                                                                            value={person.status}
                                                                            disabled={busy}
                                                                            aria-label={`Status de ${person.name}`}
                                                                            onChange={(e) => void changePersonStatus(squad, person, e.target.value)}
                                                                            className="px-2 py-1 text-[11px] rounded-md border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100"
                                                                        >
                                                                            <option value="active">{PERSON_STATUS_LABEL.active}</option>
                                                                            <option value="on_leave">{PERSON_STATUS_LABEL.on_leave}</option>
                                                                            <option value="terminated">{PERSON_STATUS_LABEL.terminated}</option>
                                                                        </select>
                                                                    </span>
                                                                </li>
                                                            );
                                                        })}
                                                        {personsWithAccountOnly.map((member) => (
                                                            <li key={member.id} className="flex items-center justify-between gap-3 text-[11px] text-zinc-700 dark:text-zinc-300">
                                                                <span className="truncate">
                                                                    {member.name}{' '}
                                                                    <span className="text-zinc-400">
                                                                        · {member.email} · {member.squad_role === 'lead' ? 'Com acesso · Líder' : 'Com acesso · Membro'} · sem cadastro de pessoa
                                                                    </span>
                                                                </span>
                                                                <button type="button" disabled={busy} aria-label={`Remover ${member.name} da squad`} onClick={() => void removeSquadMember(squad, member)} className="inline-flex items-center gap-1 text-zinc-600 dark:text-zinc-300 hover:text-rose-600">
                                                                    <Trash2 size={12} /> Remover acesso
                                                                </button>
                                                            </li>
                                                        ))}
                                                    </ul>
                                                )}
                                            </div>

                                            <div className="space-y-1.5">
                                                <p className="text-[11px] font-semibold text-zinc-600 dark:text-zinc-300">Adicionar quem já tem conta na organização</p>
                                                <div className="flex flex-wrap gap-2">
                                                    <select value={addMemberUserId} onChange={(e) => setAddMemberUserId(e.target.value)} className={inputClass} aria-label="Membro da organização para adicionar">
                                                        <option value="">Selecionar membro…</option>
                                                        {addableMembers.map((m) => (
                                                            <option key={m.user_id} value={m.user_id}>{m.name} ({m.email})</option>
                                                        ))}
                                                    </select>
                                                    <select value={addMemberRole} onChange={(e) => setAddMemberRole(e.target.value)} className={inputClass} aria-label="Papel na squad">
                                                        <option value="member">Membro</option>
                                                        <option value="lead">Líder</option>
                                                    </select>
                                                    <button type="button" disabled={busy || !addMemberUserId} onClick={() => void addSquadMember(squad)} className={buttonClass}>
                                                        <Plus size={14} /> Adicionar
                                                    </button>
                                                </div>
                                            </div>

                                            <div className="space-y-1.5">
                                                <p className="text-[11px] font-semibold text-zinc-600 dark:text-zinc-300">Cadastrar pessoa (com ou sem login)</p>
                                                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2">
                                                    <label className="block flex-1">
                                                        <span className={labelClass}>Nome completo <span className="text-rose-500">*</span></span>
                                                        <input value={personName} onChange={(e) => setPersonName(e.target.value)} placeholder="Nome da pessoa" className={inputClass} />
                                                    </label>
                                                    <label className="block flex-1">
                                                        <span className={labelClass}>E-mail corporativo <span className="text-rose-500">*</span></span>
                                                        <input type="email" value={personEmail} onChange={(e) => setPersonEmail(e.target.value)} placeholder="pessoa@empresa.com.br" className={inputClass} />
                                                    </label>
                                                    <label className="block flex-1">
                                                        <span className={labelClass}>Cargo</span>
                                                        <input value={personJobTitle} onChange={(e) => setPersonJobTitle(e.target.value)} placeholder="Cargo (opcional)" className={inputClass} />
                                                    </label>
                                                    <div className="flex-1"><span className={labelClass}>Senioridade</span><select value={personSeniority} onChange={(e) => setPersonSeniority(e.target.value)} className={inputClass} aria-label="Senioridade">
                                                        <option value="">Senioridade…</option>
                                                        <option value="junior">Júnior</option>
                                                        <option value="mid">Pleno</option>
                                                        <option value="senior">Sênior</option>
                                                        <option value="staff">Staff</option>
                                                    </select></div>
                                                </div>
                                                <div className="flex-1"><span className={labelClass}>Vincular conta existente</span><select value={personUserId} onChange={(e) => handlePersonUserChange(e.target.value)} className={inputClass} aria-label="Vincular conta existente (opcional)">
                                                    <option value="">Sem vínculo de conta (cadastro sem login)</option>
                                                    {members
                                                        .filter((m) => !personList.some((p) => p.user_id === m.user_id))
                                                        .map((m) => (
                                                            <option key={m.user_id} value={m.user_id}>{m.name} ({m.email}) — já tem conta</option>
                                                        ))}
                                                </select></div>
                                                <button type="button" disabled={busy || !personName.trim() || !personEmail.trim()} onClick={() => void createPerson(squad)} className={buttonClass}>
                                                    <Plus size={14} /> Cadastrar pessoa
                                                </button>
                                            </div>
                                        </div>
                                    )}
                                </li>
                            );
                        })}
                    </ul>
                )}
            </div>

            <div className="space-y-2">
                <h4 className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">Membros da organização</h4>
                {members.length === 0 ? (
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">Nenhum membro carregado.</p>
                ) : (
                    <ul className="space-y-1.5">
                        {members.map((member) => (
                            <li key={member.id} className={`flex items-center justify-between gap-3 ${rowClass}`}>
                                <span className="font-medium text-zinc-800 dark:text-zinc-200 truncate">
                                    {member.name} <span className="font-normal text-zinc-400">· {member.email}</span>
                                </span>
                                <span className="flex items-center gap-2 whitespace-nowrap">
                                    {member.role === 'owner' ? (
                                        <span className="text-zinc-500 dark:text-zinc-400">Owner</span>
                                    ) : (
                                        <select
                                            value={member.role}
                                            disabled={busy}
                                            aria-label={`Papel de ${member.name}`}
                                            onChange={(e) => void changeMemberRole(member, e.target.value)}
                                            className="px-2 py-1 text-[11px] rounded-md border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100"
                                        >
                                            <option value="admin">Admin</option>
                                            <option value="member">Membro</option>
                                        </select>
                                    )}
                                    {member.role !== 'owner' && (
                                        <button type="button" disabled={busy} onClick={() => void removeOrganizationMember(member)} className="inline-flex items-center gap-1 text-zinc-600 dark:text-zinc-300 hover:text-rose-600">
                                            <Trash2 size={13} /> Remover
                                        </button>
                                    )}
                                </span>
                            </li>
                        ))}
                    </ul>
                )}
            </div>

            <div className="space-y-2">
                <h4 className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">Convidar por e-mail</h4>
                <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_auto] gap-2">
                    <label className="block flex-1">
                        <span className={labelClass}>E-mail corporativo <span className="text-rose-500">*</span></span>
                        <input type="email" value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} placeholder="pessoa@empresa.com.br" className={inputClass} />
                    </label>
                    <div className="flex-1"><span className={labelClass}>Squad do convite</span><select value={inviteSquadId} onChange={(e) => setInviteSquadId(e.target.value)} className={inputClass} aria-label="Squad do convite">
                        <option value="">Sem squad inicial</option>
                        {squads.filter((s) => s.status !== 'archived').map((squad) => (
                            <option key={squad.id} value={squad.id}>{squad.name}</option>
                        ))}
                    </select></div>
                    <button type="button" disabled={busy || !inviteEmail.trim()} onClick={() => void createInvite()} className={buttonClass}>
                        <Mail size={14} /> Criar convite
                    </button>
                </div>
                {inviteLink && (
                    <div className="flex items-center gap-2 rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-950 px-3 py-2">
                        <span className="text-[11px] font-mono text-zinc-600 dark:text-zinc-300 truncate flex-1">{inviteLink}</span>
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
        </section>
    );
}
