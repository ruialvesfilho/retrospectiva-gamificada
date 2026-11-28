import { useEffect, useState } from 'react';
import { reconcileRemaining } from '../shared/retroLogic';

interface UseCountdownTimerOptions {
    /** Remaining seconds as persisted by the server at `updatedAt`. */
    remainingSec: number;
    running: boolean;
    /** Epoch ms when the server persisted `remainingSec`. */
    updatedAt: number;
    /**
     * Server-authoritative alert level for this timer. When it changes we
     * re-anchor from the snapshot instead of trusting the local tick.
     */
    alertLevel?: string;
}

/**
 * Countdown display for a server-owned timer.
 *
 * Two sources of truth are reconciled: the persisted anchor
 * (`remainingSec` + `updatedAt`) and a local 1s tick used only for smooth
 * display. Every snapshot, and every time the tab regains focus, the anchor
 * wins — which is what removes the drift of throttled background tabs.
 */
export function useCountdownTimer({
    remainingSec,
    running,
    updatedAt,
    alertLevel,
}: UseCountdownTimerOptions): number {
    const [liveSec, setLiveSec] = useState(() =>
        reconcileRemaining(remainingSec, running, updatedAt),
    );

    // Re-anchor whenever the server tells us something new.
    useEffect(() => {
        setLiveSec(reconcileRemaining(remainingSec, running, updatedAt));
    }, [remainingSec, running, updatedAt, alertLevel]);

    useEffect(() => {
        if (!running) return;
        const id = window.setInterval(() => {
            setLiveSec((prev) => Math.max(0, prev - 1));
        }, 1000);
        return () => window.clearInterval(id);
    }, [running, updatedAt, remainingSec]);

    // Background tabs throttle timers; reconcile the moment we are visible again.
    useEffect(() => {
        if (!running) return;
        const onVisibility = () => {
            if (document.visibilityState === 'visible') {
                setLiveSec(reconcileRemaining(remainingSec, running, updatedAt));
            }
        };
        document.addEventListener('visibilitychange', onVisibility);
        return () => document.removeEventListener('visibilitychange', onVisibility);
    }, [remainingSec, running, updatedAt]);

    return liveSec;
}