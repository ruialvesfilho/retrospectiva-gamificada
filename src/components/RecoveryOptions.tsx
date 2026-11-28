import { Clock, Scissors, Timer } from 'lucide-react';

interface RecoveryOptionsProps {
    /** Only rendered when the session is behind, per the spec. */
    visible: boolean;
    isFacilitator: boolean;
    hasActiveTopicTimer: boolean;
    onShortenTopic: () => void;
    onExtendSession: () => void;
}

/**
 * Recovery guidance for a session running behind. Shown to everyone as a hint,
 * but only the facilitator gets the actionable controls.
 */
export function RecoveryOptions({
    visible,
    isFacilitator,
    hasActiveTopicTimer,
    onShortenTopic,
    onExtendSession,
}: RecoveryOptionsProps) {
    if (!visible) return null;

    return (
        <div
            data-testid="recovery-options"
            className="flex flex-wrap items-center gap-2 rounded-lg border border-rose-500/40 bg-rose-500/5 px-3 py-2"
        >
            <span className="text-xs font-semibold text-rose-700 dark:text-rose-300 inline-flex items-center gap-1.5">
                <Clock size={13} aria-hidden="true" />
                Sessão atrasada — opções de recuperação
            </span>

            {isFacilitator ? (
                <div className="flex flex-wrap items-center gap-1.5">
                    <button
                        type="button"
                        onClick={onShortenTopic}
                        disabled={!hasActiveTopicTimer}
                        title={
                            hasActiveTopicTimer
                                ? 'Reduzir o timer do tópico atual para 3 minutos'
                                : 'Nenhum tópico em discussão'
                        }
                        className="h-7 px-2 rounded-md border border-rose-500/40 bg-white/70 dark:bg-zinc-900/70 text-[11px] font-medium text-rose-700 dark:text-rose-300 hover:bg-rose-500/10 disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center gap-1"
                    >
                        <Scissors size={12} aria-hidden="true" />
                        Encurtar tópico
                    </button>
                    <button
                        type="button"
                        onClick={onExtendSession}
                        title="Adicionar 5 minutos ao timer da sessão"
                        className="h-7 px-2 rounded-md border border-rose-500/40 bg-white/70 dark:bg-zinc-900/70 text-[11px] font-medium text-rose-700 dark:text-rose-300 hover:bg-rose-500/10 inline-flex items-center gap-1"
                    >
                        <Timer size={12} aria-hidden="true" />
                        +5 min na sessão
                    </button>
                </div>
            ) : (
                <span className="text-[11px] text-rose-600/80 dark:text-rose-300/80">
                    O facilitador pode encurtar o tópico atual ou estender a sessão.
                </span>
            )}
        </div>
    );
}