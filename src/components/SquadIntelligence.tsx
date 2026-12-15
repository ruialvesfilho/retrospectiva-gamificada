import { useCallback, useEffect, useMemo, useState } from 'react';
import type { SquadSummary } from './OrgAdminPanel';

interface IntelligenceBlock {
    ceremoniesCompleted: number;
    participation: {
        averageParticipants: number;
        participationRate: number;
        uniqueParticipants: number;
        currentMembers: number;
    };
    actions: {
        created: number;
        completed: number;
        completionRate: number;
    };
}

interface SquadIntelligenceData extends IntelligenceBlock {
    squadName: string;
    period: { from: string; to: string };
}

interface OrgSquadRow extends IntelligenceBlock {
    squadId: string;
    squadName: string;
}

interface OrganizationIntelligenceData {
    period: { from: string; to: string };
    totals: IntelligenceBlock;
    squads: OrgSquadRow[];
}

interface SquadIntelligenceProps {
    token: string;
    organizationId: string;
    squadId: string;
    squadName: string;
    squads: SquadSummary[];
    isOrgAdmin: boolean;
}

const PRESETS = [
    { days: 30, label: '30 dias' },
    { days: 90, label: '90 dias' },
    { days: 365, label: '12 meses' },
] as const;

function fmtDate(isoDate: string): string {
    const [y, m, d] = isoDate.split('-');
    return `${d}/${m}/${y}`;
}

function fmtInt(value: number): string {
    return value.toLocaleString('pt-BR');
}

function fmt1(value: number): string {
    return value.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

const cardClass =
    'rounded-xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-zinc-900/90 p-5';
const labelClass = 'text-[11px] font-bold uppercase tracking-widest text-zinc-500 dark:text-zinc-400';

function KpiBlock({ data }: { data: IntelligenceBlock }) {
    const completionWidth = Math.min(100, Math.max(0, data.actions.completionRate));
    return (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className={cardClass}>
                <p className={labelClass}>Retrospectivas realizadas</p>
                <p className="mt-2 text-3xl font-extrabold text-zinc-900 dark:text-zinc-100">
                    {fmtInt(data.ceremoniesCompleted)}
                </p>
                <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">encerradas no período</p>
            </div>
            <div className={cardClass}>
                <p className={labelClass}>Participação</p>
                <p className="mt-2 text-3xl font-extrabold text-zinc-900 dark:text-zinc-100">
                    {fmt1(data.participation.averageParticipants)}
                    <span className="text-sm font-semibold text-zinc-500 dark:text-zinc-400"> /cerimônia</span>
                </p>
                <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                    {fmt1(data.participation.participationRate)}% dos membros atuais ·{' '}
                    {fmtInt(data.participation.uniqueParticipants)} únicos no período
                </p>
            </div>
            <div className={cardClass}>
                <p className={labelClass}>Ações concluídas</p>
                <p className="mt-2 text-3xl font-extrabold text-zinc-900 dark:text-zinc-100">
                    {fmtInt(data.actions.completed)}
                    <span className="text-sm font-semibold text-zinc-500 dark:text-zinc-400">
                        {' '}/ {fmtInt(data.actions.created)}
                    </span>
                </p>
                <div className="mt-2 h-2 rounded-full bg-zinc-100 dark:bg-zinc-800 overflow-hidden" aria-hidden="true">
                    <div
                        className="h-full bg-violet-600 rounded-full"
                        style={{ width: `${completionWidth}%` }}
                    />
                </div>
                <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                    {fmt1(data.actions.completionRate)}% de conclusão
                </p>
            </div>
        </div>
    );
}

export function SquadIntelligence({
    token,
    organizationId,
    squadId,
    squadName,
    squads,
    isOrgAdmin,
}: SquadIntelligenceProps) {
    const [presetDays, setPresetDays] = useState<number>(90);
    const [mode, setMode] = useState<'squad' | 'organization'>('squad');
    const [orgFilterSquadId, setOrgFilterSquadId] = useState<string>('');
    const [squadData, setSquadData] = useState<SquadIntelligenceData | null>(null);
    const [orgData, setOrgData] = useState<OrganizationIntelligenceData | null>(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const period = useMemo(() => {
        const now = new Date();
        const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
        const from = new Date(today.getTime() - (presetDays - 1) * 86_400_000);
        return { from: from.toISOString().slice(0, 10), to: today.toISOString().slice(0, 10) };
    }, [presetDays]);

    const effectiveMode = isOrgAdmin ? mode : 'squad';

    const request = useCallback(
        async <T,>(path: string): Promise<T> => {
            const res = await fetch(path, {
                headers: { Authorization: `Bearer ${token}` },
            });
            const data = (await res.json().catch(() => ({}))) as T & { error?: string };
            if (!res.ok) throw new Error(data.error || 'Falha ao carregar indicadores.');
            return data;
        },
        [token],
    );

    useEffect(() => {
        let cancelled = false;
        setLoading(true);
        setError(null);
        const query = `from=${period.from}&to=${period.to}`;
        const load = async () => {
            try {
                if (effectiveMode === 'organization') {
                    const data = await request<{ intelligence: OrganizationIntelligenceData }>(
                        `/api/organizations/${organizationId}/intelligence?${query}`,
                    );
                    if (!cancelled) setOrgData(data.intelligence);
                } else {
                    const data = await request<{ intelligence: SquadIntelligenceData }>(
                        `/api/organizations/${organizationId}/squads/${squadId}/intelligence?${query}`,
                    );
                    if (!cancelled) setSquadData(data.intelligence);
                }
            } catch (err) {
                if (!cancelled) {
                    setError(err instanceof Error ? err.message : 'Não foi possível carregar os indicadores.');
                }
            } finally {
                if (!cancelled) setLoading(false);
            }
        };
        void load();
        return () => {
            cancelled = true;
        };
    }, [effectiveMode, organizationId, squadId, period, request]);

    const displayedBlock: IntelligenceBlock | null = useMemo(() => {
        if (effectiveMode === 'organization') {
            if (!orgData) return null;
            if (!orgFilterSquadId) return orgData.totals;
            return orgData.squads.find((s) => s.squadId === orgFilterSquadId) ?? orgData.totals;
        }
        return squadData;
    }, [effectiveMode, orgData, orgFilterSquadId, squadData]);

    const displayedTitle =
        effectiveMode === 'organization'
            ? orgFilterSquadId
                ? `Organização · ${orgData?.squads.find((s) => s.squadId === orgFilterSquadId)?.squadName ?? ''}`
                : 'Organização (todas as squads)'
            : squadData?.squadName ?? squadName;

    return (
        <section className="space-y-4" aria-label="Indicadores de cerimônias">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h2 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
                        Indicadores · {displayedTitle}
                    </h2>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                        {fmtDate(period.from)} até {fmtDate(period.to)} · baseadas nas retrospectivas encerradas
                    </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                    {isOrgAdmin && (
                        <div className="flex gap-1.5 mr-2" role="tablist" aria-label="Escopo dos indicadores">
                            <button
                                type="button"
                                role="tab"
                                aria-selected={effectiveMode === 'squad'}
                                disabled={loading}
                                onClick={() => setMode('squad')}
                                className={`px-3 py-1.5 rounded-lg text-xs font-semibold disabled:opacity-60 ${effectiveMode === 'squad'
                                        ? 'bg-violet-600 text-white'
                                        : 'text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                                    }`}
                            >
                                {squadName}
                            </button>
                            <button
                                type="button"
                                role="tab"
                                aria-selected={effectiveMode === 'organization'}
                                disabled={loading}
                                onClick={() => setMode('organization')}
                                className={`px-3 py-1.5 rounded-lg text-xs font-semibold disabled:opacity-60 ${effectiveMode === 'organization'
                                        ? 'bg-violet-600 text-white'
                                        : 'text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                                    }`}
                            >
                                Organização
                            </button>
                        </div>
                    )}
                    <div className="flex gap-1.5" aria-label="Período">
                        {PRESETS.map((preset) => (
                            <button
                                key={preset.days}
                                type="button"
                                disabled={loading}
                                onClick={() => setPresetDays(preset.days)}
                                className={`px-3 py-1.5 rounded-lg text-xs font-semibold disabled:opacity-60 ${presetDays === preset.days
                                        ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900'
                                        : 'border border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                                    }`}
                            >
                                {preset.label}
                            </button>
                        ))}
                    </div>
                </div>
            </div>

            {effectiveMode === 'organization' && isOrgAdmin && (
                <label className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
                    Filtrar por squad
                    <select
                        value={orgFilterSquadId}
                        disabled={loading}
                        onChange={(e) => setOrgFilterSquadId(e.target.value)}
                        aria-label="Filtrar consolidação por squad"
                        className="px-2.5 py-2 text-xs rounded-lg border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 focus:outline-none normal-case tracking-normal font-medium"
                    >
                        <option value="">Todas as squads</option>
                        {squads.map((squad) => (
                            <option key={squad.id} value={squad.id}>
                                {squad.name}
                            </option>
                        ))}
                    </select>
                </label>
            )}

            {error && (
                <div role="alert" className="p-3 rounded-xl border border-rose-500/30 bg-rose-500/10 text-xs text-rose-600 dark:text-rose-300">
                    {error}
                </div>
            )}

            {loading ? (
                <p className="text-xs text-zinc-500 dark:text-zinc-400">Carregando indicadores…</p>
            ) : displayedBlock ? (
                <>
                    <KpiBlock data={displayedBlock} />
                    {displayedBlock.ceremoniesCompleted === 0 && (
                        <p className="text-xs text-zinc-500 dark:text-zinc-400">
                            Nenhuma retrospectiva encerrada neste período.
                        </p>
                    )}
                    {effectiveMode === 'organization' && orgData && (
                        <div className={`${cardClass} divide-y divide-zinc-100 dark:divide-white/[0.06]`}>
                            <p className={`${labelClass} pb-2`}>Breakdown por squad</p>
                            {orgData.squads.map((squad) => (
                                <button
                                    key={squad.squadId}
                                    type="button"
                                    onClick={() => setOrgFilterSquadId(squad.squadId)}
                                    className="w-full flex flex-wrap items-center justify-between gap-2 py-2.5 text-left text-xs text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white"
                                >
                                    <span className="font-semibold">{squad.squadName}</span>
                                    <span className="text-zinc-500 dark:text-zinc-400">
                                        {fmtInt(squad.ceremoniesCompleted)} realizadas · média{' '}
                                        {fmt1(squad.participation.averageParticipants)} · ações{' '}
                                        {fmtInt(squad.actions.completed)}/{fmtInt(squad.actions.created)}
                                    </span>
                                </button>
                            ))}
                        </div>
                    )}
                </>
            ) : (
                <p className="text-xs text-zinc-500 dark:text-zinc-400">Sem dados de indicadores para este período.</p>
            )}
        </section>
    );
}
