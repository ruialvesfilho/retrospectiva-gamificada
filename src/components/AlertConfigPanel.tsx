import { useCallback, useEffect, useState } from 'react';
import { Bell, BellOff, BellRing } from 'lucide-react';
import type { AlertConfig } from '../shared/retroTypes';

type PermissionState = 'unsupported' | NotificationPermission;

function readPermission(): PermissionState {
    if (typeof window === 'undefined' || typeof Notification === 'undefined') {
        return 'unsupported';
    }
    return Notification.permission;
}

interface AlertConfigPanelProps {
    config: AlertConfig;
    isFacilitator: boolean;
    /** Called with the partial update; the parent sends it to the server. */
    onUpdate: (update: {
        soundEnabled?: boolean;
        stageBudgetAlertsEnabled?: boolean;
        thresholds?: { warningSec?: number; urgencySec?: number };
    }) => void;
    /** Mirrors the effective opt-in up to the parent, which fires notifications. */
    onNotificationsChange?: (enabled: boolean) => void;
}

/**
 * Facilitator-only alert configuration plus the participant-level browser
 * notification opt-in.
 *
 * Notification permission is requested strictly inside the click handler (never
 * on mount), because browsers block or penalize automatic prompts. When the API
 * is unavailable the control is rendered as clearly unsupported instead of
 * disappearing, so the user understands why.
 */
export function AlertConfigPanel({
    config,
    isFacilitator,
    onUpdate,
    onNotificationsChange,
}: AlertConfigPanelProps) {
    const [permission, setPermission] = useState<PermissionState>('unsupported');
    const [optedIn, setOptedIn] = useState(false);

    useEffect(() => {
        setPermission(readPermission());
    }, []);

    const notificationsOn = permission === 'granted' && optedIn;

    useEffect(() => {
        onNotificationsChange?.(notificationsOn);
    }, [notificationsOn, onNotificationsChange]);

    const requestNotifications = useCallback(async () => {
        if (permission === 'unsupported') return;
        if (permission === 'granted') {
            setOptedIn((prev) => !prev);
            return;
        }
        try {
            const result = await Notification.requestPermission();
            setPermission(result);
            setOptedIn(result === 'granted');
        } catch {
            // Denial or a blocked prompt must never break the flow.
            setPermission(readPermission());
            setOptedIn(false);
        }
    }, [permission]);

    return (
        <section
            data-testid="alert-config-panel"
            className="rounded-xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-zinc-900/90 p-4 space-y-3"
        >
            <h3 className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                Alertas de tempo
            </h3>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                        type="checkbox"
                        checked={config.soundEnabled}
                        disabled={!isFacilitator}
                        onChange={(e) => onUpdate({ soundEnabled: e.target.checked })}
                        className="h-3.5 w-3.5 rounded border-zinc-300 dark:border-zinc-600"
                    />
                    <span className="text-zinc-700 dark:text-zinc-300">Som para todos</span>
                </label>

                <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                        type="checkbox"
                        checked={config.stageBudgetAlertsEnabled}
                        disabled={!isFacilitator}
                        onChange={(e) => onUpdate({ stageBudgetAlertsEnabled: e.target.checked })}
                        className="h-3.5 w-3.5 rounded border-zinc-300 dark:border-zinc-600"
                    />
                    <span className="text-zinc-700 dark:text-zinc-300">Alerta de orçamento de etapa</span>
                </label>

                <label className="inline-flex items-center gap-2">
                    <span className="text-zinc-500 dark:text-zinc-400">Aviso em</span>
                    <select
                        value={config.thresholds.warningSec}
                        disabled={!isFacilitator}
                        onChange={(e) => onUpdate({ thresholds: { warningSec: Number(e.target.value) } })}
                        className="h-7 rounded-md border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-950 px-1.5 text-xs"
                    >
                        <option value={60}>1 min</option>
                        <option value={120}>2 min</option>
                        <option value={300}>5 min</option>
                        <option value={600}>10 min</option>
                    </select>
                </label>

                <label className="inline-flex items-center gap-2">
                    <span className="text-zinc-500 dark:text-zinc-400">Urgência em</span>
                    <select
                        value={config.thresholds.urgencySec}
                        disabled={!isFacilitator}
                        onChange={(e) => onUpdate({ thresholds: { urgencySec: Number(e.target.value) } })}
                        className="h-7 rounded-md border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-950 px-1.5 text-xs"
                    >
                        <option value={30}>30 s</option>
                        <option value={60}>1 min</option>
                        <option value={120}>2 min</option>
                    </select>
                </label>
            </div>

            <div className="pt-2 border-t border-zinc-200 dark:border-white/10">
                {permission === 'unsupported' ? (
                    <span className="text-[11px] text-zinc-500 dark:text-zinc-400 inline-flex items-center gap-1.5">
                        <BellOff size={12} aria-hidden="true" />
                        Notificações do navegador não são suportadas aqui.
                    </span>
                ) : (
                    <button
                        type="button"
                        onClick={() => void requestNotifications()}
                        aria-pressed={notificationsOn}
                        className={`h-7 px-2 rounded-md border text-[11px] font-medium inline-flex items-center gap-1.5 ${notificationsOn
                            ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                            : 'border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                            }`}
                    >
                        {notificationsOn ? <BellRing size={12} aria-hidden="true" /> : <Bell size={12} aria-hidden="true" />}
                        {permission === 'denied'
                            ? 'Notificações bloqueadas pelo navegador'
                            : notificationsOn
                                ? 'Notificações ativas'
                                : 'Ativar notificações'}
                    </button>
                )}
            </div>
        </section>
    );
}