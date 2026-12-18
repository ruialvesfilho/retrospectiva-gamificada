import { useEffect, useState, type ReactNode } from 'react';
import { X } from 'lucide-react';
import type { OrgMemberSummary, PersonSummary } from './OrgAdminPanel';

export const SENIORITY_LABEL: Record<string, string> = {
    junior: 'Júnior',
    mid: 'Pleno',
    senior: 'Sênior',
    staff: 'Especialista',
};

const PERSON_STATUS_OPTIONS = [
    { value: 'active', label: 'Ativo (Disponível)' },
    { value: 'on_leave', label: 'Em licença' },
    { value: 'terminated', label: 'Desligado' },
];

const inputClass =
    'w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-white/10 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-violet-500/40';
const labelClass = 'block text-[11px] font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400 mb-1.5';

function Field({ label, required, span, children }: { label: string; required?: boolean; span?: boolean; children: ReactNode }) {
    return (
        <div className={span ? 'sm:col-span-2' : undefined}>
            <label className={labelClass}>
                {label}
                {required ? <span className="text-rose-500"> *</span> : null}
            </label>
            {children}
        </div>
    );
}

interface IntegranteFormModalProps {
    token: string;
    organizationId: string;
    squadId: string;
    squadName: string;
    mode: 'create' | 'edit' | 'view';
    initialPerson?: PersonSummary | null;
    presetUserId?: string | null;
    members: OrgMemberSummary[];
    linkedUserIds: string[];
    onClose: () => void;
    onSaved: (message: string) => void;
}

export function IntegranteFormModal({
    token,
    organizationId,
    squadId,
    squadName,
    mode,
    initialPerson,
    presetUserId,
    members,
    linkedUserIds,
    onClose,
    onSaved,
}: IntegranteFormModalProps) {
    const readOnly = mode === 'view';
    const [name, setName] = useState(initialPerson?.name ?? '');
    const [email, setEmail] = useState(initialPerson?.email ?? '');
    const [jobTitle, setJobTitle] = useState(initialPerson?.job_title ?? '');
    const [seniority, setSeniority] = useState(initialPerson?.seniority ?? '');
    const [badgeId, setBadgeId] = useState(initialPerson?.badge_id ?? '');
    const [hireDate, setHireDate] = useState(initialPerson?.hire_date ?? '');
    const [status, setStatus] = useState(initialPerson?.status ?? 'active');
    const [primaryStack, setPrimaryStack] = useState(initialPerson?.primary_stack ?? '');
    const [userId, setUserId] = useState(initialPerson?.user_id ?? presetUserId ?? '');
    const [grantAccess, setGrantAccess] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const authHeaders = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

    const applyAccount = (nextUserId: string, currentUserId: string) => {
        if (!nextUserId || nextUserId === currentUserId) return;
        const member = members.find((m) => m.user_id === nextUserId);
        if (!member) return;
        setName(member.name);
        setEmail(member.email);
        if (member.job_title) setJobTitle(member.job_title);
        if (member.seniority) setSeniority(member.seniority);
    };

    const handleUserChange = (nextUserId: string) => {
        applyAccount(nextUserId, userId);
        setUserId(nextUserId);
    };

    useEffect(() => {
        if (presetUserId) {
            const member = members.find((m) => m.user_id === presetUserId);
            if (member) {
                setName(member.name);
                setEmail(member.email);
                if (member.job_title) setJobTitle(member.job_title);
                if (member.seniority) setSeniority(member.seniority);
                setUserId(presetUserId);
            }
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape' && !busy) onClose();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [busy, onClose]);

    const accountOptions = members.filter(
        (m) => !linkedUserIds.includes(m.user_id) || m.user_id === userId,
    );

    const save = async () => {
        if (readOnly) return;
        setBusy(true);
        setError(null);
        const payload = {
            name: name.trim(),
            email: email.trim(),
            userId: userId || null,
            badgeId: badgeId.trim() || null,
            jobTitle: jobTitle.trim() || null,
            seniority: seniority || null,
            primaryStack: primaryStack.trim() || null,
            hireDate: hireDate || null,
            status,
        };
        try {
            if (mode === 'create') {
                const res = await fetch(`/api/organizations/${organizationId}/squads/${squadId}/persons`, {
                    method: 'POST',
                    headers: authHeaders,
                    body: JSON.stringify(payload),
                });
                const data = (await res.json().catch(() => ({}))) as { error?: string };
                if (!res.ok) throw new Error(data.error || 'Não foi possível cadastrar o integrante.');
                if (grantAccess && userId) {
                    const memberRes = await fetch(
                        `/api/organizations/${organizationId}/squads/${squadId}/members`,
                        {
                            method: 'POST',
                            headers: authHeaders,
                            body: JSON.stringify({ userId, squadRole: 'member' }),
                        },
                    );
                    const memberData = (await memberRes.json().catch(() => ({}))) as { error?: string };
                    if (!memberRes.ok) {
                        onSaved(`Integrante cadastrado, mas o acesso à squad não foi concedido: ${memberData.error || 'falha ao conceder acesso.'}`);
                        return;
                    }
                    onSaved('Integrante cadastrado com acesso à squad.');
                    return;
                }
                onSaved('Integrante cadastrado.');
            } else if (initialPerson) {
                const res = await fetch(
                    `/api/organizations/${organizationId}/squads/${squadId}/persons/${initialPerson.id}`,
                    { method: 'PATCH', headers: authHeaders, body: JSON.stringify(payload) },
                );
                const data = (await res.json().catch(() => ({}))) as { error?: string };
                if (!res.ok) throw new Error(data.error || 'Não foi possível atualizar o integrante.');
                onSaved('Integrante atualizado.');
            }
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Não foi possível salvar o integrante.');
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label={mode === 'create' ? 'Cadastrar Integrante' : mode === 'view' ? 'Visualizar Integrante' : 'Editar Integrante'}>
            <button
                type="button"
                aria-label="Fechar"
                className="absolute inset-0 bg-black/60 backdrop-blur-sm cursor-default"
                onClick={() => !busy && onClose()}
            />
            <div className="relative w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-900 shadow-2xl">
                <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-200 dark:border-white/10">
                    <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                        {mode === 'create' ? 'Cadastrar Integrante' : mode === 'view' ? 'Visualizar Integrante' : 'Editar Integrante'}
                    </h3>
                    <button
                        type="button"
                        disabled={busy}
                        onClick={onClose}
                        aria-label="Fechar formulário"
                        className="p-1.5 rounded-lg border border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-60"
                    >
                        <X size={14} />
                    </button>
                </div>

                <div className="px-6 py-5 space-y-4">
                    {error && (
                        <div role="alert" className="p-2.5 rounded-lg border border-rose-500/30 bg-rose-500/10 text-xs text-rose-600 dark:text-rose-300">
                            {error}
                        </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <Field label="Nome completo" required>
                            <input value={name} disabled={busy || readOnly} onChange={(e) => setName(e.target.value)} placeholder="Nome completo" className={inputClass} />
                        </Field>
                        <Field label="E-mail corporativo" required>
                            <input type="email" value={email} disabled={busy || readOnly} onChange={(e) => setEmail(e.target.value)} placeholder="pessoa@empresa.com.br" className={inputClass} />
                        </Field>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        <Field label="Alocar na squad" required>
                            <input value={squadName} readOnly disabled className={inputClass} aria-label="Squad de alocação" />
                        </Field>
                        <Field label="Cargo">
                            <input value={jobTitle} disabled={busy || readOnly} onChange={(e) => setJobTitle(e.target.value)} placeholder="Ex.: Desenvolvedor, PO" className={inputClass} />
                        </Field>
                        <Field label="Senioridade">
                            <select value={seniority} disabled={busy || readOnly} onChange={(e) => setSeniority(e.target.value)} className={inputClass} aria-label="Senioridade">
                                <option value="">Não informada</option>
                                <option value="junior">Júnior</option>
                                <option value="mid">Pleno</option>
                                <option value="senior">Sênior</option>
                                <option value="staff">Especialista</option>
                            </select>
                        </Field>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        <Field label="ID Crachá">
                            <input value={badgeId} disabled={busy || readOnly} onChange={(e) => setBadgeId(e.target.value)} placeholder="Ex.: 123456" className={inputClass} />
                        </Field>
                        <Field label="Data contratação">
                            <input type="date" value={hireDate} disabled={busy || readOnly} onChange={(e) => setHireDate(e.target.value)} className={inputClass} aria-label="Data de contratação" />
                        </Field>
                        <Field label="Status operacional">
                            <select value={status} disabled={busy || readOnly} onChange={(e) => setStatus(e.target.value)} className={inputClass} aria-label="Status operacional">
                                {PERSON_STATUS_OPTIONS.map((opt) => (
                                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                                ))}
                            </select>
                        </Field>
                    </div>

                    <Field label="Stack principal (separe por vírgula)">
                        <input value={primaryStack} disabled={busy || readOnly} onChange={(e) => setPrimaryStack(e.target.value)} placeholder="Ex.: PostgreSQL, React, TypeScript" className={inputClass} />
                    </Field>

                    <Field label="Vincular conta existente">
                        <select
                            value={userId}
                            disabled={busy}
                            onChange={(e) => handleUserChange(e.target.value)}
                            className={inputClass}
                            aria-label="Vincular conta existente (opcional)"
                        >
                            <option value="">Sem vínculo de conta (cadastro sem login)</option>
                            {accountOptions.map((m) => (
                                <option key={m.user_id} value={m.user_id}>{m.name} ({m.email}) — já tem conta</option>
                            ))}
                        </select>
                    </Field>

                    {mode === 'create' && userId && !presetUserId && (
                        <label className="flex items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300">
                            <input type="checkbox" checked={grantAccess} disabled={busy || readOnly} onChange={(e) => setGrantAccess(e.target.checked)} className="h-4 w-4 rounded accent-violet-600" />
                            Conceder acesso à squad ao salvar (papel Membro)
                        </label>
                    )}
                </div>

                <div className="flex items-center justify-end gap-2 px-6 py-4 border-t border-zinc-200 dark:border-white/10">
                    <button
                        type="button"
                        disabled={busy}
                        onClick={onClose}
                        className="px-4 py-2 rounded-lg border border-zinc-200 dark:border-white/10 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-60"
                    >
                        {readOnly ? 'Fechar' : 'Cancelar'}
                    </button>
                    {!readOnly && (
                    <button
                        type="button"
                        disabled={busy || !name.trim() || !email.trim()}
                        onClick={() => void save()}
                        className="px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold disabled:opacity-60 inline-flex items-center gap-1.5"
                    >
                        {busy ? 'Salvando…' : mode === 'create' ? 'Salvar Integrante' : 'Salvar alterações'}
                    </button>
                    )}
                </div>
            </div>
        </div>
    );
}
