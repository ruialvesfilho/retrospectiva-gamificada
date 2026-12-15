import { useState } from 'react';
import { Archive, Check, Copy, Mail, Plus, X } from 'lucide-react';

export interface OrgSummary {
    id: string;
    name: string;
    slug: string;
    role: string;
}

export interface SquadSummary {
    id: string;
    name: string;
    archived_at: string | null;
}

interface OrgAdminPanelProps {
    token: string;
    organizations: OrgSummary[];
    organizationId: string;
    squads: SquadSummary[];
    onContextChanged: () => void;
    onClose: () => void;
}

/**
 * Painel mínimo de administração da organização (owner/admin):
 * criar organização/squad, arquivar squad e convidar por e-mail.
 * O convite é distribuído por link copiável até existir provedor de e-mail.
 */
export function OrgAdminPanel({
    token,
    organizations,
    organizationId,
    squads,
    onContextChanged,
    onClose,
}: OrgAdminPanelProps) {
    const [newOrgName, setNewOrgName] = useState('');
    const [newSquadName, setNewSquadName] = useState('');
    const [inviteEmail, setInviteEmail] = useState('');
    const [inviteSquadId, setInviteSquadId] = useState('');
    const [inviteLink, setInviteLink] = useState<string | null>(null);
    const [copied, setCopied] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(null);

    const authHeaders = {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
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

    const createOrganization = () =>
        run(async () => {
            const res = await fetch('/api/organizations', {
                method: 'POST',
                headers: authHeaders,
                body: JSON.stringify({ name: newOrgName.trim() }),
            });
            const data = (await res.json()) as { error?: string };
            if (!res.ok) throw new Error(data.error || 'Não foi possível criar a organização.');
            setNewOrgName('');
            setNotice('Organização criada. Ela já aparece no seletor acima.');
            onContextChanged();
        }, 'Não foi possível criar a organização.');

    const createSquad = () =>
        run(async () => {
            const res = await fetch(`/api/organizations/${organizationId}/squads`, {
                method: 'POST',
                headers: authHeaders,
                body: JSON.stringify({ name: newSquadName.trim() }),
            });
            const data = (await res.json()) as { error?: string };
            if (!res.ok) throw new Error(data.error || 'Não foi possível criar a squad.');
            setNewSquadName('');
            setNotice('Squad criada.');
            onContextChanged();
        }, 'Não foi possível criar a squad.');

    const archiveSquad = (squad: SquadSummary) =>
        run(async () => {
            if (!window.confirm(`Arquivar a squad "${squad.name}"? As retrospectivas dela continuam guardadas.`)) return;
            const res = await fetch(`/api/organizations/${organizationId}/squads/${squad.id}/archive`, {
                method: 'POST',
                headers: authHeaders,
            });
            const data = (await res.json()) as { error?: string };
            if (!res.ok) throw new Error(data.error || 'Não foi possível arquivar a squad.');
            setNotice(`Squad "${squad.name}" arquivada.`);
            onContextChanged();
        }, 'Não foi possível arquivar a squad.');

    const createInvite = () =>
        run(async () => {
            const res = await fetch(`/api/organizations/${organizationId}/invitations`, {
                method: 'POST',
                headers: authHeaders,
                body: JSON.stringify({
                    email: inviteEmail.trim(),
                    squadId: inviteSquadId || null,
                    squadRole: inviteSquadId ? 'member' : null,
                }),
            });
            const data = (await res.json()) as { token?: string; error?: string };
            if (!res.ok || !data.token) throw new Error(data.error || 'Não foi possível criar o convite.');
            setInviteLink(`${window.location.origin}/?invite=${data.token}`);
            setInviteEmail('');
            setCopied(false);
            setNotice('Convite criado. Copie o link e envie para a pessoa convidada.');
        }, 'Não foi possível criar o convite.');

    const inputClass =
        'w-full px-3 py-2 text-xs rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-zinc-400/40';
    const buttonClass =
        'px-3 py-2 rounded-lg border border-zinc-200 dark:border-white/10 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-60';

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
                        <input value={newOrgName} onChange={(e) => setNewOrgName(e.target.value)} placeholder="Nome da organização" className={inputClass} />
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
                        <input value={newSquadName} onChange={(e) => setNewSquadName(e.target.value)} placeholder="Ex.: Checkout" className={inputClass} />
                        <button type="button" disabled={busy || !newSquadName.trim()} onClick={() => void createSquad()} className={buttonClass}>
                            <Plus size={14} /> Criar
                        </button>
                    </div>
                </div>
            </div>

            <div className="space-y-2">
                <h4 className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">Organizações das quais você participa</h4>
                {organizations.length === 0 ? (
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">Nenhuma organização ainda.</p>
                ) : (
                    <ul className="space-y-1.5">
                        {organizations.map((org) => (
                            <li key={org.id} className="flex items-center justify-between gap-3 text-xs rounded-lg border border-zinc-200 dark:border-white/10 px-3 py-2">
                                <span className="font-medium text-zinc-800 dark:text-zinc-200 truncate">
                                    {org.name}
                                    {org.id === organizationId ? <span className="text-zinc-400 font-normal"> (atual)</span> : null}
                                </span>
                                <span className="text-zinc-500 dark:text-zinc-400 whitespace-nowrap">
                                    {org.role === 'owner' ? 'Owner' : org.role === 'admin' ? 'Admin' : 'Membro'}
                                </span>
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
                        {squads.map((squad) => (
                            <li key={squad.id} className="flex items-center justify-between gap-3 text-xs rounded-lg border border-zinc-200 dark:border-white/10 px-3 py-2">
                                <span className="font-medium text-zinc-800 dark:text-zinc-200">
                                    {squad.name}
                                    {squad.archived_at ? <span className="text-zinc-400 font-normal"> (arquivada)</span> : null}
                                </span>
                                {!squad.archived_at && (
                                    <button type="button" disabled={busy} onClick={() => void archiveSquad(squad)} className="inline-flex items-center gap-1 text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white">
                                        <Archive size={13} /> Arquivar
                                    </button>
                                )}
                            </li>
                        ))}
                    </ul>
                )}
            </div>

            <div className="space-y-2">
                <h4 className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">Convidar por e-mail</h4>
                <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_auto] gap-2">
                    <input type="email" value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} placeholder="pessoa@empresa.com.br" className={inputClass} />
                    <select value={inviteSquadId} onChange={(e) => setInviteSquadId(e.target.value)} className={inputClass} aria-label="Squad do convite">
                        <option value="">Sem squad inicial</option>
                        {squads.filter((s) => !s.archived_at).map((squad) => (
                            <option key={squad.id} value={squad.id}>{squad.name}</option>
                        ))}
                    </select>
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
