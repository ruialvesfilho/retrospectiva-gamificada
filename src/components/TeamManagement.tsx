import { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, Pencil, Plus, Trash2, UserCheck, UserX } from 'lucide-react';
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

export function TeamManagement({ token, organizationId, squads, isOrgAdmin }: TeamManagementProps) {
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

    const selectedSquad = managedSquads.find((s) => s.id === selectedSquadId) ?? null;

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

    const situationText = (row: IntegranteRow): string => {
        if (row.access) {
            const base = row.access.squad_role === 'lead' ? 'Com acesso · Líder' : 'Com acesso · Membro';
            if (row.person) return base;
            return row.personSquadName
                ? `${base} · ficha noutra squad (${row.personSquadName})`
                : `${base} · sem cadastro de pessoa`;
        }
        return row.person?.user_id ? 'Tem conta, sem acesso à squad' : 'Sem login';
    };

    if (managedSquads.length === 0) {
        return (
            <section className="bg-white dark:bg-zinc-900/90 border border-zinc-200 dark:border-white/[0.08] rounded-xl p-6">
                <h2 className="text-base font-bold text-zinc-900 dark:text-zinc-100">Gestão de times</h2>
                <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
                    Nenhuma squad ativa disponível para gestão. Você precisa liderar uma squad (ou ter papel de
                    administrador da organização) para gerir integrantes aqui.
                </p>
            </section>
        );
    }

    return (
        <section className="space-y-4" aria-label="Gestão de Integrantes">
            <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                    <h1 className="text-lg font-bold text-zinc-900 dark:text-zinc-100">Gestão de Integrantes (Membros)</h1>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                        Selecione a squad para visualizar missão, composição e gerir os cadastros das pessoas.
                    </p>
                </div>
                <div className="flex items-center gap-2">
                    <label className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
                        Squad
                        <select
                            value={selectedSquadId ?? ''}
                            disabled={loading || busy}
                            onChange={(e) => setSelectedSquadId(e.target.value)}
                            aria-label="Selecionar squad para gestão"
                            className="ml-2 px-2.5 py-2 text-xs rounded-lg border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 focus:outline-none"
                        >
                            {managedSquads.map((s) => (
                                <option key={s.id} value={s.id}>{s.name}</option>
                            ))}
                        </select>
                    </label>
                    <button
                        type="button"
                        disabled={!selectedSquadId || busy}
                        onClick={() => setModal({ mode: 'create' })}
                        className="px-3.5 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60"
                    >
                        <Plus size={14} /> Adicionar Integrante
                    </button>
                </div>
            </div>

            <div className="flex gap-1.5" role="tablist" aria-label="Seções da gestão de times">
                <button
                    type="button"
                    role="tab"
                    aria-selected={section === 'members'}
                    onClick={() => setSection('members')}
                    className={`px-3.5 py-2 rounded-lg text-xs font-semibold ${
                        section === 'members'
                            ? 'bg-violet-600 text-white'
                            : 'border border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                    }`}
                >
                    Integrantes
                </button>
                <button
                    type="button"
                    role="tab"
                    aria-selected={section === 'indicators'}
                    onClick={() => setSection('indicators')}
                    className={`px-3.5 py-2 rounded-lg text-xs font-semibold ${
                        section === 'indicators'
                            ? 'bg-violet-600 text-white'
                            : 'border border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                    }`}
                >
                    Indicadores
                </button>
            </div>

            {section === 'indicators' && selectedSquad ? (
                <SquadIntelligence
                    token={token}
                    organizationId={organizationId}
                    squadId={selectedSquad.id}
                    squadName={selectedSquad.name}
                    squads={managedSquads}
                    isOrgAdmin={isOrgAdmin}
                />
            ) : (
                <>
            {error && (
                <div role="alert" className="p-3 rounded-xl border border-rose-500/30 bg-rose-500/10 text-xs text-rose-600 dark:text-rose-300">
                    {error}
                </div>
            )}
            {notice && (
                <div role="status" className="p-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-xs text-emerald-600 dark:text-emerald-300 inline-flex items-center gap-1.5">
                    <Check size={13} /> {notice}
                </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-[2fr_1fr] gap-4">
                <div className="rounded-xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-zinc-900/90 p-5">
                    <p className="text-[11px] font-bold uppercase tracking-widest text-rose-500">Missão da Squad</p>
                    <p className="mt-2 text-sm font-medium text-zinc-800 dark:text-zinc-100">
                        {selectedSquad?.mission || 'Sem missão cadastrada — defina em Organização → Squads.'}
                    </p>
                </div>
                <div className="rounded-xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-zinc-900/90 p-5 flex items-center gap-4">
                    <div>
                        <p className="text-3xl font-extrabold text-zinc-900 dark:text-zinc-100">{rows.length}</p>
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">Total</p>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                        {seniorityCounts.map(([seniority, count]) => (
                            <span key={seniority} className="px-2 py-1 rounded-md border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-950 text-[10px] font-bold uppercase text-zinc-600 dark:text-zinc-300">
                                {count} {SENIORITY_LABEL[seniority] ?? seniority}
                            </span>
                        ))}
                        {seniorityCounts.length === 0 && (
                            <span className="text-[11px] text-zinc-500 dark:text-zinc-400">Sem senioridade registrada</span>
                        )}
                    </div>
                </div>
            </div>

            {loading ? (
                <p className="text-xs text-zinc-500 dark:text-zinc-400">Carregando integrantes…</p>
            ) : rows.length === 0 ? (
                <div className="rounded-xl border border-dashed border-zinc-300 dark:border-white/10 p-8 text-center">
                    <p className="text-sm font-medium text-zinc-700 dark:text-zinc-200">Nenhum integrante nesta squad ainda.</p>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">Use “Adicionar Integrante” para cadastrar a primeira pessoa.</p>
                </div>
            ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                    {rows.map((row) => {
                        const person = row.person;
                        const statusBadge = person ? (STATUS_BADGE[person.status] ?? STATUS_BADGE.active) : null;
                        const seniority = person?.seniority ?? row.access?.seniority ?? null;
                        const metaParts = [
                            seniority ? (SENIORITY_LABEL[seniority] ?? seniority) : null,
                            row.access?.squad_role === 'lead' ? 'Lead' : null,
                            person?.badge_id ? `#${person.badge_id}` : null,
                            formatDateBr(person?.hire_date ?? null),
                        ].filter(Boolean);
                        const stacks = (person?.primary_stack ?? '')
                            .split(',')
                            .map((stack) => stack.trim())
                            .filter(Boolean);
                        return (
                            <article
                                key={row.key}
                                className="rounded-xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-zinc-900/90 p-5 space-y-3"
                            >
                                <div className="flex items-start justify-between gap-3">
                                    <div className="flex items-center gap-3 min-w-0">
                                        <span className="h-11 w-11 shrink-0 rounded-full bg-gradient-to-br from-violet-500 to-indigo-600 text-white flex items-center justify-center text-sm font-bold" aria-hidden="true">
                                            {initials(row.name)}
                                        </span>
                                        <div className="min-w-0">
                                            <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100 truncate">{row.name}</h3>
                                            <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                                                {person?.job_title ?? row.access?.job_title ?? 'Cargo não informado'} · {row.email}
                                            </p>
                                        </div>
                                    </div>
                                    {statusBadge && (
                                        <span className={`shrink-0 px-2 py-0.5 rounded-full border text-[10px] font-bold ${statusBadge.className}`}>
                                            {statusBadge.label}
                                        </span>
                                    )}
                                </div>

                                <p className="text-xs text-zinc-600 dark:text-zinc-300">
                                    {metaParts.length > 0 ? metaParts.join(' · ') : 'Sem detalhes de senioridade/crachá'}
                                </p>

                                {stacks.length > 0 && (
                                    <div className="flex flex-wrap gap-1.5">
                                        {stacks.map((stack) => (
                                            <span key={stack} className="px-2 py-0.5 rounded-md bg-zinc-100 dark:bg-zinc-800 text-[10px] font-semibold uppercase text-zinc-600 dark:text-zinc-300">
                                                {stack}
                                            </span>
                                        ))}
                                    </div>
                                )}

                                <span className="inline-block px-2 py-0.5 rounded-full border border-violet-500/30 bg-violet-500/10 text-[10px] font-semibold text-violet-600 dark:text-violet-300">
                                    {situationText(row)}
                                </span>

                                <div className="flex flex-wrap gap-1.5 pt-1">
                                    {person && (
                                        <button type="button" disabled={busy} onClick={() => setModal({ mode: 'edit', person })} className="px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-white/10 text-[11px] font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 inline-flex items-center gap-1 disabled:opacity-60">
                                            <Pencil size={12} /> Editar
                                        </button>
                                    )}
                                    {!person && row.access && !row.personSquadName && (
                                        <button type="button" disabled={busy} onClick={() => setModal({ mode: 'create', presetUserId: row.access?.user_id ?? null })} className="px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-white/10 text-[11px] font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 inline-flex items-center gap-1 disabled:opacity-60">
                                            <Plus size={12} /> Cadastrar ficha
                                        </button>
                                    )}
                                    {person?.user_id && !row.access && (
                                        <button type="button" disabled={busy} onClick={() => grantAccess(person)} className="px-2.5 py-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-[11px] font-medium text-emerald-600 dark:text-emerald-300 inline-flex items-center gap-1 disabled:opacity-60">
                                            <UserCheck size={12} /> Dar acesso
                                        </button>
                                    )}
                                    {row.access && (
                                        <button type="button" disabled={busy} onClick={() => removeAccess(row)} className="px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-white/10 text-[11px] font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 inline-flex items-center gap-1 disabled:opacity-60">
                                            <UserX size={12} /> Remover acesso
                                        </button>
                                    )}
                                    {person && (
                                        <button type="button" disabled={busy} onClick={() => deletePerson(person)} className="px-2.5 py-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 text-[11px] font-medium text-rose-600 dark:text-rose-300 inline-flex items-center gap-1 disabled:opacity-60">
                                            <Trash2 size={12} /> Excluir ficha
                                        </button>
                                    )}
                                </div>
                            </article>
                        );
                    })}
                </div>
            )}

                </>
            )}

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
