import { ChevronRight, Lightbulb } from 'lucide-react';
import { RETRO_THEMES, STAGES } from '../shared/retroThemes';
import { getThemeStageDefinition } from '../shared/retroLogic';
import type { ParticipantRecord, StageNumber, ThemeId } from '../shared/retroTypes';

interface StageStepperProps {
  currentStage: StageNumber;
  themeId: ThemeId;
  isFacilitator: boolean;
  isClosed?: boolean;
  participants: ParticipantRecord[];
  onSetStage: (stage: StageNumber) => void;
}

export function StageStepper({
  currentStage,
  themeId,
  isFacilitator,
  isClosed = false,
  participants,
  onSetStage,
}: StageStepperProps) {
  const theme = RETRO_THEMES[themeId];
  const activeStageDef = getThemeStageDefinition(themeId, currentStage);
  const typingUsers = participants.filter((p) => p.connected && p.status === 'typing');

  return (
    <section className="border-b border-zinc-200 dark:border-white/[0.08] bg-zinc-50/80 dark:bg-zinc-950/60">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-3 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <nav aria-label="Etapas da Retrospectiva" className="flex flex-wrap items-center gap-1.5">
            {STAGES.map((st) => {
              const active = st.number === currentStage;
              const completed = st.number < currentStage;
              const label = getThemeStageDefinition(themeId, st.number);
              return (
                <button
                  key={st.number}
                  type="button"
                  disabled={!isFacilitator || isClosed}
                  onClick={() => onSetStage(st.number)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${active
                    ? `${theme.accentBg} font-semibold`
                    : completed
                      ? `${theme.accentSoftBg} ${theme.accentText} border ${theme.accentBorder}`
                      : 'bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 border border-zinc-200 dark:border-white/10'
                    } ${isFacilitator && !isClosed ? 'cursor-pointer hover:opacity-90' : 'cursor-default'}`}
                >
                  <span className="font-mono text-[11px]">{st.number}.</span>
                  <span>{label.shortTitle}</span>
                  <span className="hidden sm:inline font-mono text-[10px] opacity-75">
                    {st.durationMin}m
                  </span>
                </button>
              );
            })}
          </nav>

          {isFacilitator && !isClosed && currentStage < 6 && (
            <button
              type="button"
              onClick={() => onSetStage((currentStage + 1) as StageNumber)}
              className={`py-1.5 px-3.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${theme.accentBg}`}
            >
              <span>Avançar para Etapa {currentStage + 1}</span>
              <ChevronRight size={14} />
            </button>
          )}
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-zinc-600 dark:text-zinc-400">
          <div className="flex items-start sm:items-center gap-2">
            <Lightbulb size={14} className="text-amber-500 shrink-0 mt-0.5 sm:mt-0" />
            <span>
              <strong className="text-zinc-900 dark:text-zinc-200 font-semibold">
                {activeStageDef.title}:
              </strong>{' '}
              {activeStageDef.facilitationTip}
            </span>
          </div>

          {typingUsers.length > 0 && (
            <span className={`font-mono text-[11px] whitespace-nowrap ${theme.accentText}`}>
              {typingUsers.map((u) => u.name.split(' ')[0]).join(', ')} escrevendo...
            </span>
          )}
        </div>
      </div>
    </section>
  );
}
