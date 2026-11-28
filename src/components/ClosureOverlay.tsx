import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Sparkles } from 'lucide-react';
interface ClosureOverlayProps {
    seconds: number;
    onComplete: () => void;
}

/**
 * Full-screen animated thank-you shown to connected participants when the
 * facilitator closes the retrospective. Counts down from `seconds` and invokes
 * `onComplete` when it reaches zero so the client can log out.
 */
export function ClosureOverlay({ seconds, onComplete }: ClosureOverlayProps) {
    const [remaining, setRemaining] = useState(seconds);
    const completedRef = useRef(false);

    useEffect(() => {
        setRemaining(seconds);
        const id = window.setInterval(() => {
            setRemaining((prev) => {
                if (prev <= 1) {
                    window.clearInterval(id);
                    return 0;
                }
                return prev - 1;
            });
        }, 1000);
        return () => window.clearInterval(id);
    }, [seconds]);

    useEffect(() => {
        if (remaining === 0 && !completedRef.current) {
            completedRef.current = true;
            onComplete();
        }
    }, [remaining, onComplete]);

    return (
        <div
            role="dialog"
            aria-modal="true"
            aria-label="Retrospectiva encerrada"
            data-testid="closure-overlay"
            className="fixed inset-0 z-[100] flex items-center justify-center bg-zinc-950/95 backdrop-blur-md px-6"
        >
            <div className="w-full max-w-md text-center space-y-6 animate-closure-in">
                <div className="mx-auto h-20 w-20 rounded-full bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center animate-pulse">
                    <CheckCircle2 size={40} className="text-emerald-400" />
                </div>

                <div className="space-y-2">
                    <h2 className="text-2xl font-bold text-white inline-flex items-center gap-2">
                        <Sparkles size={20} className="text-amber-400" />
                        Retrospectiva encerrada!
                    </h2>
                    <p className="text-sm text-zinc-300">
                        Obrigado por participar. O resumo e as ações ficam salvos no histórico da equipe.
                    </p>
                </div>

                <div className="space-y-2">
                    <div
                        data-testid="closure-countdown"
                        className="font-mono text-5xl font-bold tabular-nums text-white"
                    >
                        {remaining}
                    </div>
                    <p className="text-xs text-zinc-400">
                        Você será desconectado em {remaining} {remaining === 1 ? 'segundo' : 'segundos'}.
                    </p>
                </div>
            </div>
        </div>
    );
}