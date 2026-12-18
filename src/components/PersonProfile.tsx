import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Pencil, Plus, SlidersHorizontal, Trash2, X } from 'lucide-react';
import type { PersonSummary } from './OrgAdminPanel';
import { SENIORITY_LABEL } from './IntegranteFormModal';

interface PersonSkill {
    id: string;
    organization_id: string;
    person_id: string;
    kind: string;
    name: string;
    level: number;
    created_at: string;
    updated_at: string;
}

type SkillKind = 'hard' | 'soft';

const SKILL_KINDS: Record<SkillKind, { tabLabel: string; heading: string; manageLabel: string; newLabel: string; placeholder: string; emptyText: string }> = {
    hard: {
        tabLabel: 'Hard Skills',
        heading: 'Competências Técnicas',
        manageLabel: 'Gerenciar Skills',
        newLabel: 'Nova competência técnica',
        placeholder: 'Ex.: Kubernetes',
        emptyText: 'Nenhuma competência técnica cadastrada ainda. Use “Gerenciar Skills” para adicionar a primeira.',
    },
    soft: {
        tabLabel: 'Soft Skills',
        heading: 'Competências Comportamentais',
        manageLabel: 'Gerenciar Soft Skills',
        newLabel: 'Nova competência comportamental',
        placeholder: 'Ex.: Comunicação',
        emptyText: 'Nenhuma competência comportamental cadastrada ainda. Use “Gerenciar Soft Skills” para adicionar a primeira.',
    },
};

interface PersonProfileProps {
    token: string;
    organizationId: string;
    person: PersonSummary;
    squadName: string;
    onBack: () => void;
}

const LEVEL_LABEL: Record<number, string> = {
    1: 'Básico',
    2: 'Intermediário',
    3: 'Avançado',
};

const LEVEL_CHIP: Record<number, string> = {
    1: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
    2: 'border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-300',
    3: 'border-violet-500/40 bg-violet-500/10 text-violet-700 dark:text-violet-300',
};

const STATUS_BADGE: Record<string, { label: string; className: string }> = {
    active: { label: 'Disponível', className: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300' },
    on_leave: { label: 'Em licença', className: 'border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-300' },
    terminated: { label: 'Desligado', className: 'border-zinc-400/30 bg-zinc-400/10 text-zinc-500 dark:text-zinc-400' },
};

const AVATAR_PALETTE = ['bg-emerald-300', 'bg-sky-300', 'bg-amber-300', 'bg-rose-300', 'bg-violet-300', 'bg-teal-300'];

function initials(name: string): string {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return '?';
    const first = parts[0]?.[0] ?? '';
    const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : '';
    return `${first}${last}`.toUpperCase();
}

function avatarColorOf(name: string): string {
    return AVATAR_PALETTE[(name.length + (name.charCodeAt(0) || 0)) % AVATAR_PALETTE.length] ?? AVATAR_PALETTE[0];
}

const inputClass =
    'w-full px-3 py-2 text-xs rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-violet-500/40 disabled:opacity-60';
const labelClass = 'block text-[11px] font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400 mb-1.5';
const primaryButtonClass =
    'inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-3 py-2 text-xs font-semibold text-white hover:bg-violet-500 disabled:opacity-60';
const iconButtonClass =
    'inline-flex h-7 w-7 items-center justify-center rounded-full border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-800 text-zinc-600 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-700 disabled:opacity-60';

export function PersonProfile({ token, organizationId, person, squadName, onBack }: PersonProfileProps) {
    const [activeKind, setActiveKind] = useState<SkillKind>('hard');
    const [skillsByKind, setSkillsByKind] = useState<Record<SkillKind, PersonSkill[]>>({ hard: [], soft: [] });
    const skills = skillsByKind[activeKind];
    const meta = SKILL_KINDS[activeKind];

    const updateSkills = useCallback((kind: SkillKind, updater: (prev: PersonSkill[]) => PersonSkill[]) => {
        setSkillsByKind((prev) => ({ ...prev, [kind]: updater(prev[kind]) }));
    }, []);
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(null);
    const [manageOpen, setManageOpen] = useState(false);
    const [manageError, setManageError] = useState<string | null>(null);
    const [newName, setNewName] = useState('');
    const [newLevel, setNewLevel] = useState('1');
    const [editingId, setEditingId] = useState<string | null>(null);
    const [editName, setEditName] = useState('');
    const [editLevel, setEditLevel] = useState('1');

    const request = useCallback(
        async (path: string, init?: RequestInit): Promise<unknown> => {
            const res = await fetch(path, {
                ...init,
                headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
            });
            const data = (await res.json().catch(() => ({}))) as { error?: string };
            if (!res.ok) throw new Error(data.error || 'Não foi possível concluir a operação.');
            return data;
        },
        [token],
    );

    const load = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const [hardData, softData] = (await Promise.all([
                request(`/api/organizations/${organizationId}/persons/${person.id}/skills?kind=hard`),
                request(`/api/organizations/${organizationId}/persons/${person.id}/skills?kind=soft`),
            ])) as [{ skills: PersonSkill[] }, { skills: PersonSkill[] }];
            setSkillsByKind({ hard: hardData.skills ?? [], soft: softData.skills ?? [] });
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Não foi possível carregar as competências.');
        } finally {
            setLoading(false);
        }
    }, [organizationId, person.id, request]);

    useEffect(() => {
        void load();
    }, [load]);

    async function runManageAction(action: () => Promise<void>, fallback: string) {
        setBusy(true);
        setManageError(null);
        try {
            await action();
        } catch (err) {
            setManageError(err instanceof Error ? err.message : fallback);
        } finally {
            setBusy(false);
        }
    }

    async function addSkill() {
        await runManageAction(async () => {
            const data = (await request(`/api/organizations/${organizationId}/persons/${person.id}/skills`, {
                method: 'POST',
                body: JSON.stringify({ name: newName, level: Number(newLevel), kind: activeKind }),
            })) as { skill: PersonSkill };
            updateSkills(activeKind, (prev) => [...prev, data.skill].sort((a, b) => a.name.localeCompare(b.name)));
            setNewName('');
            setNewLevel('1');
            setNotice(`Competência "${data.skill.name}" adicionada.`);
        }, 'Não foi possível adicionar a competência.');
    }

    async function saveEdit(skill: PersonSkill) {
        await runManageAction(async () => {
            const data = (await request(`/api/organizations/${organizationId}/persons/${person.id}/skills/${skill.id}`, {
                method: 'PATCH',
                body: JSON.stringify({ name: editName, level: Number(editLevel), kind: skill.kind }),
            })) as { skill: PersonSkill };
            updateSkills(skill.kind as SkillKind, (prev) =>
                prev.map((s) => (s.id === skill.id ? data.skill : s)).sort((a, b) => a.name.localeCompare(b.name)),
            );
            setEditingId(null);
            setNotice(`Competência "${data.skill.name}" atualizada.`);
        }, 'Não foi possível atualizar a competência.');
    }

    async function removeSkill(skill: PersonSkill) {
        if (!window.confirm(`Remover a competência "${skill.name}" de ${person.name}?`)) return;
        await runManageAction(async () => {
            await request(`/api/organizations/${organizationId}/persons/${person.id}/skills/${skill.id}?kind=${skill.kind}`, { method: 'DELETE' });
            updateSkills(skill.kind as SkillKind, (prev) => prev.filter((s) => s.id !== skill.id));
            setNotice(`Competência "${skill.name}" removida.`);
        }, 'Não foi possível remover a competência.');
    }

    function startEdit(skill: PersonSkill) {
        setManageError(null);
        setEditingId(skill.id);
        setEditName(skill.name);
        setEditLevel(String(skill.level));
    }

    const stacks = (person.primary_stack ?? '')
        .split(',')
        .map((stack) => stack.trim())
        .filter(Boolean);
    const statusBadge = STATUS_BADGE[person.status] ?? STATUS_BADGE.active;
    const seniorityLabel = person.seniority ? (SENIORITY_LABEL[person.seniority] ?? person.seniority) : null;

    const futureTabs = ['Pontos +/−', '1:1s', 'Eventos', 'PDI', 'Visão Geral'];

    return (
        <section className="rounded-xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-zinc-900/90 p-5">
            <button
                type="button"
                onClick={onBack}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-600 dark:text-zinc-300 hover:text-violet-600 dark:hover:text-violet-300"
            >
                <ArrowLeft size={14} /> Gestão de times
            </button>

            <div className="mt-4 flex flex-wrap items-start gap-4">
                <span className={`inline-flex h-16 w-16 shrink-0 items-center justify-center rounded-full text-lg font-extrabold text-zinc-900 ${avatarColorOf(person.name)}`} aria-hidden="true">
                    {initials(person.name)}
                </span>
                <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                        <h1 className="text-lg font-bold text-zinc-900 dark:text-zinc-50">{person.name}</h1>
                        {person.badge_id && <span className="text-sm font-bold text-violet-600 dark:text-violet-300">#{person.badge_id}</span>}
                        {statusBadge && (
                            <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold whitespace-nowrap ${statusBadge.className}`}>
                                {statusBadge.label.toUpperCase()}
                            </span>
                        )}
                    </div>
                    <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-300">
                        {[person.job_title ?? 'Cargo não informado', seniorityLabel].filter(Boolean).join(' · ')}
                    </p>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">{person.email}</p>
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex items-center rounded-full border border-violet-500/40 bg-violet-500/10 px-2 py-0.5 text-[10px] font-bold text-violet-700 dark:text-violet-300">
                            {squadName}
                        </span>
                        {stacks.map((stack) => (
                            <span key={stack} className="rounded-md bg-zinc-100 px-2 py-0.5 text-[10px] font-semibold uppercase text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                                {stack}
                            </span>
                        ))}
                    </div>
                </div>
            </div>

            <div className="mt-5 flex flex-wrap gap-x-5 gap-y-2 border-b border-zinc-200 dark:border-white/10" role="tablist" aria-label="Sessões do perfil">
                {(['hard', 'soft'] as SkillKind[]).map((kind) => {
                    const active = kind === activeKind;
                    return (
                        <button
                            key={kind}
                            type="button"
                            role="tab"
                            aria-selected={active}
                            onClick={() => {
                                setActiveKind(kind);
                                setNotice(null);
                                setError(null);
                            }}
                            className={active
                                ? '-mb-px border-b-2 border-violet-600 px-1 pb-2 text-xs font-bold text-violet-600 dark:text-violet-300'
                                : 'cursor-pointer px-1 pb-2 text-xs font-bold text-zinc-500 hover:text-violet-600 dark:text-zinc-400 dark:hover:text-violet-300'}
                        >
                            {SKILL_KINDS[kind].tabLabel} <span className="font-semibold text-zinc-400">({skillsByKind[kind].length})</span>
                        </button>
                    );
                })}
                {futureTabs.map((label) => (
                    <button
                        key={label}
                        type="button"
                        disabled
                        title="Em breve"
                        className="inline-flex cursor-not-allowed items-center gap-1.5 px-1 pb-2 text-xs font-bold text-zinc-400 dark:text-zinc-500"
                    >
                        {label}
                        <span className="rounded-full border border-zinc-300 dark:border-white/15 px-1.5 py-px text-[9px] font-semibold uppercase">em breve</span>
                    </button>
                ))}
            </div>

            <div className="mt-4">
                {error && (
                    <div role="alert" className="mb-3 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                        {error}
                    </div>
                )}
                {notice && (
                    <div className="mb-3 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300">
                        {notice}
                    </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-sm font-bold text-zinc-900 dark:text-zinc-50">{meta.heading}</h2>
                    <button
                        type="button"
                        disabled={loading || busy}
                        className={primaryButtonClass}
                        onClick={() => {
                            setManageError(null);
                            setEditingId(null);
                            setManageOpen(true);
                        }}
                    >
                        <SlidersHorizontal size={14} /> {meta.manageLabel}
                    </button>
                </div>

                {loading ? (
                    <p className="mt-4 text-xs text-zinc-500 dark:text-zinc-400">Carregando competências…</p>
                ) : skills.length === 0 ? (
                    <div className="mt-4 rounded-lg border border-dashed border-zinc-300 dark:border-white/15 px-3 py-6 text-center text-xs text-zinc-500 dark:text-zinc-400">
                        {meta.emptyText}
                    </div>
                ) : (
                    <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
                        {skills.map((skill) => (
                            <article key={skill.id} className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-white/[0.08] dark:bg-zinc-900/90">
                                <h3 className="truncate text-sm font-semibold text-zinc-900 dark:text-zinc-100">{skill.name}</h3>
                                <span className={`mt-2 inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold ${LEVEL_CHIP[skill.level] ?? LEVEL_CHIP[1]}`}>
                                    {skill.level} · {(LEVEL_LABEL[skill.level] ?? '').toUpperCase()}
                                </span>
                            </article>
                        ))}
                    </div>
                )}
            </div>

            {manageOpen && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label={meta.manageLabel}>
                    <button type="button" aria-label="Fechar" className="absolute inset-0 cursor-default bg-black/60 backdrop-blur-sm" onClick={() => !busy && setManageOpen(false)} />
                    <div className="relative max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-zinc-200 bg-white shadow-2xl dark:border-white/10 dark:bg-zinc-900">
                        <div className="flex items-center justify-between border-b border-zinc-200 px-6 py-4 dark:border-white/10">
                            <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">{meta.manageLabel}</h3>
                            <button
                                type="button"
                                disabled={busy}
                                onClick={() => setManageOpen(false)}
                                aria-label="Fechar gerenciador"
                                className="rounded-lg border border-zinc-200 p-1.5 text-zinc-600 hover:bg-zinc-100 disabled:opacity-60 dark:border-white/10 dark:text-zinc-300 dark:hover:bg-zinc-800"
                            >
                                <X size={14} />
                            </button>
                        </div>

                        <div className="space-y-4 px-6 py-5">
                            {manageError && (
                                <div role="alert" className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-600 dark:text-rose-300">
                                    {manageError}
                                </div>
                            )}

                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_170px_auto] sm:items-end">
                                <div>
                                    <label className={labelClass} htmlFor="nova-competencia">{meta.newLabel}</label>
                                    <input id="nova-competencia" value={newName} disabled={busy} onChange={(e) => setNewName(e.target.value)} placeholder={meta.placeholder} className={inputClass} />
                                </div>
                                <div>
                                    <label className={labelClass} htmlFor="novo-nivel">Nível</label>
                                    <select id="novo-nivel" value={newLevel} disabled={busy} onChange={(e) => setNewLevel(e.target.value)} className={inputClass} aria-label="Nível da nova competência">
                                        <option value="1">1 · Básico</option>
                                        <option value="2">2 · Intermediário</option>
                                        <option value="3">3 · Avançado</option>
                                    </select>
                                </div>
                                <button type="button" disabled={busy || !newName.trim()} className={primaryButtonClass} onClick={() => void addSkill()}>
                                    <Plus size={14} /> Adicionar
                                </button>
                            </div>

                            <div className="space-y-2">
                                {skills.map((skill) =>
                                    editingId === skill.id ? (
                                        <div key={skill.id} className="grid grid-cols-1 gap-2 rounded-lg border border-violet-500/40 bg-violet-500/5 p-3 sm:grid-cols-[1fr_150px_auto_auto] sm:items-end">
                                            <div>
                                                <label className={labelClass} htmlFor={`editar-nome-${skill.id}`}>Nome</label>
                                                <input id={`editar-nome-${skill.id}`} value={editName} disabled={busy} onChange={(e) => setEditName(e.target.value)} className={inputClass} />
                                            </div>
                                            <div>
                                                <label className={labelClass} htmlFor={`editar-nivel-${skill.id}`}>Nível</label>
                                                <select id={`editar-nivel-${skill.id}`} value={editLevel} disabled={busy} onChange={(e) => setEditLevel(e.target.value)} className={inputClass} aria-label={`Nível de ${skill.name}`}>
                                                    <option value="1">1 · Básico</option>
                                                    <option value="2">2 · Intermediário</option>
                                                    <option value="3">3 · Avançado</option>
                                                </select>
                                            </div>
                                            <button type="button" disabled={busy || !editName.trim()} className={primaryButtonClass} onClick={() => void saveEdit(skill)}>
                                                Salvar
                                            </button>
                                            <button type="button" disabled={busy} className="rounded-lg border border-zinc-200 px-3 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-100 disabled:opacity-60 dark:border-white/10 dark:text-zinc-300 dark:hover:bg-zinc-800" onClick={() => setEditingId(null)}>
                                                Cancelar
                                            </button>
                                        </div>
                                    ) : (
                                        <div key={skill.id} className="flex items-center justify-between gap-2 rounded-lg border border-zinc-200 px-3 py-2 dark:border-white/10">
                                            <span className="flex min-w-0 items-center gap-2">
                                                <span className="truncate text-xs font-semibold text-zinc-800 dark:text-zinc-100">{skill.name}</span>
                                                <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold whitespace-nowrap ${LEVEL_CHIP[skill.level] ?? LEVEL_CHIP[1]}`}>
                                                    {skill.level} · {(LEVEL_LABEL[skill.level] ?? '').toUpperCase()}
                                                </span>
                                            </span>
                                            <span className="flex shrink-0 items-center gap-1.5">
                                                <button type="button" disabled={busy} title="Editar" aria-label={`Editar ${skill.name}`} className={iconButtonClass} onClick={() => startEdit(skill)}>
                                                    <Pencil size={13} />
                                                </button>
                                                <button type="button" disabled={busy} title="Remover" aria-label={`Remover ${skill.name}`} className={`${iconButtonClass} text-rose-600 hover:bg-rose-600 hover:text-white dark:text-rose-300`} onClick={() => void removeSkill(skill)}>
                                                    <Trash2 size={13} />
                                                </button>
                                            </span>
                                        </div>
                                    ),
                                )}
                                {skills.length === 0 && (
                                    <p className="text-xs text-zinc-500 dark:text-zinc-400">Nenhuma competência cadastrada ainda.</p>
                                )}
                            </div>
                        </div>

                        <div className="flex items-center justify-end border-t border-zinc-200 px-6 py-4 dark:border-white/10">
                            <button type="button" disabled={busy} onClick={() => setManageOpen(false)} className="rounded-lg border border-zinc-200 px-4 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-100 disabled:opacity-60 dark:border-white/10 dark:text-zinc-300 dark:hover:bg-zinc-800">
                                Fechar
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </section>
    );
}
