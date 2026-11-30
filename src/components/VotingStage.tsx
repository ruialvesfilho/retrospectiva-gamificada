import { useEffect } from 'react';
import { Check, ChevronRight, Lock, Layers, ThumbsUp } from 'lucide-react';
import { RETRO_THEMES } from '../shared/retroThemes';
import type {
  ActionItemRecord,
  CardRecord,
  KudosRecord,
  ThemeId,
  VoteTargetRecord,
} from '../shared/retroTypes';
import { ColumnDistributionChart, ThemeHookGraphic } from './ThemeVisuals';

interface VotingStageProps {
  themeId: ThemeId;
  cards: CardRecord[];
  voteTargets: VoteTargetRecord[];
  remainingVotes: number;
  maxVotesPerUser: number;
  isFacilitator: boolean;
  actions?: ActionItemRecord[];
  kudos?: KudosRecord[];
  onToggleVote: (target: { type: 'card' | 'cluster'; id: string }) => void;
  onFinishVoting: () => void;
}

export function VotingStage({
  themeId,
  cards,
  voteTargets,
  remainingVotes,
  maxVotesPerUser,
  isFacilitator,
  actions = [],
  kudos = [],
  onToggleVote,
  onFinishVoting,
}: VotingStageProps) {
  const theme = RETRO_THEMES[themeId];
  const cardMap = new Map(cards.map((c) => [c.id, c]));

  // Keyboard shortcuts 1, 2, 3 vote on the first 3 targets directly
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }
      if (e.key === '1' || e.key === '2' || e.key === '3') {
        const idx = Number(e.key) - 1;
        const voteTarget = voteTargets[idx];
        if (voteTarget) {
          e.preventDefault();
          onToggleVote({ type: voteTarget.type, id: voteTarget.id });
        }
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [voteTargets, onToggleVote]);

  return (
    <div className="space-y-5">
      {theme.hookTitle && (
        <ThemeHookGraphic themeId={themeId} cards={cards} actions={actions} kudos={kudos} />
      )}
      <div className={`rounded-xl border ${theme.accentBorder} bg-white dark:bg-zinc-900/90 p-5 flex flex-wrap items-center justify-between gap-4`}>
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-sm font-bold text-zinc-900 dark:text-zinc-100">
            <Lock size={15} className={theme.accentText} />
            <span>Votação Anônima · {theme.emoji} {theme.name}</span>
          </div>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Grupos contam como um único tópico. Atalhos: pressione <kbd className="font-mono px-1.5 py-0.5 rounded border border-zinc-300 dark:border-white/15">1</kbd>,{' '}
            <kbd className="font-mono px-1.5 py-0.5 rounded border border-zinc-300 dark:border-white/15">2</kbd> ou{' '}
            <kbd className="font-mono px-1.5 py-0.5 rounded border border-zinc-300 dark:border-white/15">3</kbd> para votar nos primeiros tópicos.
          </p>
        </div>

        <div className="flex items-center gap-4">
          <div className="text-right">
            <div className="text-xs text-zinc-500 dark:text-zinc-400">Seus votos disponíveis</div>
            <div
              data-testid="remaining-votes"
              className={`font-mono text-lg font-bold tabular-nums ${theme.accentText}`}
            >
              {remainingVotes} / {maxVotesPerUser}
            </div>
          </div>

          {isFacilitator && (
            <button
              type="button"
              onClick={onFinishVoting}
              className={`py-2 px-4 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${theme.accentBg}`}
            >
              <span>Encerrar Votação &amp; Ordenar</span>
              <ChevronRight size={14} />
            </button>
          )}
        </div>
      </div>

      {cards.length > 0 && (
        <section className="rounded-xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-zinc-900/90 p-4">
          <ColumnDistributionChart themeId={themeId} cards={cards} showVotes={true} voteTargets={voteTargets} />
        </section>
      )}

      {voteTargets.length === 0 ? (
        <div className="rounded-xl border border-dashed border-zinc-300 dark:border-white/15 p-10 text-center text-sm text-zinc-500 dark:text-zinc-400">
          Nenhum tópico disponível para votação. Volte à Etapa 2 ou 3 para criar cards.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {voteTargets.map((target, index) => {
            const isGroup = target.type === 'cluster';
            const memberCards = target.cardIds
              .map((id) => cardMap.get(id))
              .filter((c): c is CardRecord => Boolean(c));
            const firstCard = memberCards[0];
            const col = theme.columns.find((c) => c.id === target.columnId);
            const shortcut = index < 3 ? index + 1 : null;

            return (
              <div
                key={`${target.type}-${target.id}`}
                data-testid={`vote-target-${target.type}-${target.id}`}
                className={`rounded-xl border p-4 flex flex-col justify-between gap-4 transition-colors ${target.userVoted
                  ? `${theme.accentBorder} ${theme.accentSoftBg}`
                  : 'border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-zinc-900/90'
                  }`}
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                    <span className="truncate inline-flex items-center gap-1">
                      {col?.emoji} {col?.title}
                      {isGroup && (
                        <>
                          <span aria-hidden="true">·</span>
                          <Layers size={11} />
                          <span>{memberCards.length} cards</span>
                        </>
                      )}
                    </span>
                    {shortcut && (
                      <span className="font-mono text-[11px] text-zinc-400 shrink-0">
                        Tecla [{shortcut}]
                      </span>
                    )}
                  </div>

                  {isGroup ? (
                    <div className="space-y-1.5">
                      <p className={`text-sm font-semibold ${theme.accentText}`}>{target.label}</p>
                      <ul className="space-y-1">
                        {memberCards.map((c) => (
                          <li
                            key={c.id}
                            className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed pl-2 border-l border-zinc-200 dark:border-white/10"
                          >
                            {c.content}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : (
                    <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100 leading-relaxed">
                      {firstCard?.content ?? target.label}
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-between pt-3 border-t border-zinc-100 dark:border-white/[0.06]">
                  <span className="font-mono text-xs font-semibold tabular-nums text-zinc-700 dark:text-zinc-300">
                    {target.voteCount} {target.voteCount === 1 ? 'voto' : 'votos'}
                  </span>

                  <button
                    type="button"
                    disabled={!target.userVoted && remainingVotes <= 0}
                    onClick={() => onToggleVote({ type: target.type, id: target.id })}
                    className={`py-1.5 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-40 whitespace-nowrap ${target.userVoted
                      ? theme.accentBg
                      : 'border border-zinc-200 dark:border-white/15 bg-zinc-50 dark:bg-zinc-950 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                      }`}
                  >
                    {target.userVoted ? <Check size={13} /> : <ThumbsUp size={13} />}
                    <span>{target.userVoted ? 'Votado' : 'Votar'}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
