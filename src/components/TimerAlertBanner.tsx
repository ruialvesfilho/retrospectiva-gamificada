import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, BellRing, TimerOff } from 'lucide-react';
import type { AlertLevel, AlertTimerKind } from '../shared/retroTypes';

interface TimerAlertBannerProps {
    level: AlertLevel;
    timer: AlertTimerKind;
    remainingSec: number;
    /** How long the banner stays visible after the alert, in ms. */
    visibleMs?: number;
}

const LEVEL_COPY: Record<
    Exclude<AlertLevel, 'none'>,
    { title: string; tone: string; icon: typeof AlertTriangle }
> = {
    warning: {
        title: 'Tempo de atenção',
        tone: 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300',
        icon: AlertTriangle,
    },
    urgency: {
        title: 'Tempo quase esgotado',
        tone: 'border-rose-500/50 bg-rose-500/10 text-rose-700 dark:text-rose-300',
        icon: BellRing,
    },
    finished: {
        title: 'Tempo encerrado',
        tone: 'border-rose-600/60 bg-rose-600/15 text-rose-800 dark:text-rose-200',
        icon: TimerOff,
    },
};

function formatClock(totalSec: number): string {
    const safe = Math.max(0, Math.floor(totalSec));
    const min = Math.floor(safe / 60);
    const sec = safe % 60;
    return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

/**
 * Transient banner for a crossed timer threshold, plus the `aria-live` region
 * that announces the level exactly once per crossing.
 *
 * A level already present on the first render is treated as history: a
 * participant who joins or reconnects mid-countdown must not be shown (or told
 * about) an alert that was emitted before they arrived.
 */
export function TimerAlertBanner({
    level,
    timer,
    remainingSec,
    visibleMs = 6000,
}: TimerAlertBannerProps) {
    const [visible, setVisible] = useState(false);
    const announcedRef = useRef<AlertLevel | null>(null);

    useEffect(() => {
        const previous = announcedRef.current;
        announcedRef.current = level;

        // First observation, or a return to 'none': nothing new to announce.
        if (previous === null || level === 'none') {
            setVisible(false);
            return;
        }
        if (previous === level) return;

        setVisible(true);
        const id = window.setTimeout(() => setVisible(false), visibleMs);
        return () => window.clearTimeout(id);
    }, [level, timer, visibleMs]);

    const copy = level === 'none' ? null : LEVEL_COPY[level];
    const timerLabel = timer === 'topic' ? 'do tópico' : 'da sessão';

    return (
        <>
            {/* Polite live region: announced once per level change. */}
            <div aria-live="polite" aria-atomic="true" className="sr-only">
                {visible && copy
                    ? `${copy.title}: timer ${timerLabel} com ${formatClock(remainingSec)} restantes.`
                    : ''}
            </div>

            {visible && copy && (
                <div
                    role="status"
                    data-testid={`timer-alert-${timer}-${level}`}
                    className={`animate-alert-banner flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium ${copy.tone}`}
                >
                    <copy.icon size={14} className="shrink-0" aria-hidden="true" />
                    <span className="truncate">
                        {copy.title} — timer {timerLabel}: {formatClock(remainingSec)}
                    </span>
                </div>
            )}
        </>
    );
}