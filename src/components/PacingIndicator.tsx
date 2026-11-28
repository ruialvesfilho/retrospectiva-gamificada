import { Gauge, TrendingDown, TrendingUp, Minus } from 'lucide-react';
import type { SessionPacing } from '../shared/retroTypes';

interface PacingIndicatorProps {
    pacing: SessionPacing;
    deltaSec: number;
}

const PACING_COPY: Record<
    SessionPacing,
    { label: string; hint: string; tone: string; icon: typeof Gauge }
> = {
    ahead: {
        label: 'Adiantada',
        hint: 'Há folga no orçamento das etapas.',
        tone: 'text-emerald-600 dark:text-emerald-400 border-emerald-500/30 bg-emerald-500/10',
        icon: TrendingUp,
    },
    on_pace: {
        label: 'No ritmo',
        hint: 'A sessão está dentro do orçamento previsto.',
        tone: 'text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-white/10 bg-zinc-100 dark:bg-zinc-900',
        icon: Minus,
    },
    at_risk: {
        label: 'Atenção',
        hint: 'A etapa atual já passou do seu orçamento.',
        tone: 'text-amber-600 dark:text-amber-400 border-amber-500/40 bg-amber-500/10',
        icon: Gauge,
    },
    behind: {
        label: 'Atrasada',
        hint: 'A sessão está atrás do orçamento das etapas.',
        tone: 'text-rose-600 dark:text-rose-400 border-rose-500/40 bg-rose-500/10',
        icon: TrendingDown,
    },
};

function formatDelta(deltaSec: number): string {
    const abs = Math.abs(Math.round(deltaSec));
    const min = Math.floor(abs / 60);
    const sec = abs % 60;
    const text = min > 0 ? `${min}min ${String(sec).padStart(2, '0')}s` : `${sec}s`;
    return deltaSec >= 0 ? `+${text}` : `-${text}`;
}

/**
 * Session pacing badge. Purely informational — it never blocks an action, which
 * keeps the facilitator in control of the trade-off.
 */
export function PacingIndicator({ pacing, deltaSec }: PacingIndicatorProps) {
    const copy = PACING_COPY[pacing];
    const Icon = copy.icon;

    return (
        <span
            data-testid={`pacing-indicator-${pacing}`}
            title={`${copy.hint} (${formatDelta(deltaSec)} vs. orçamento)`}
            className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-semibold whitespace-nowrap ${copy.tone}`}
        >
            <Icon size={11} aria-hidden="true" />
            {copy.label}
            <span className="font-mono opacity-70">{formatDelta(deltaSec)}</span>
        </span>
    );
}