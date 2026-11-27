import { useEffect, useState } from 'react';
import {
  CheckSquare,
  Clock,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Square,
  Zap,
} from 'lucide-react';
import { POWER_UPS, RETRO_THEMES } from '../shared/retroThemes';
import type {
  ActionItemRecord,
  CardRecord,
  ParticipantRecord,
  PowerUpEvent,
  RoomMetadata,
} from '../shared/retroTypes';
import { AvatarIcon } from './AvatarIcon';

interface ActionStageProps {
  room: RoomMetadata;
  cards: CardRecord[];
  participants: ParticipantRecord[];
  actions: ActionItemRecord[];
  powerUps: PowerUpEvent[];
  isFacilitator: boolean;
  onTopicTimerControl: (
    action: 'start' | 'pause' | 'reset' | 'select_topic',
    payload?: { cardId?: string | null; title?: string | null; durationSec?: number },
  ) => void;
  onTriggerPowerUp: (powerUpId: string) => void;
  onCreateAction: (payload: {
    title: string;
    acceptanceCriteria: string;
    dueDate: string;
    assignees: string[];
    linkedCardId: string | null;
  }) => void;
  onToggleAction: (actionId: string) => void;
}

function formatSec(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function ActionStage({
  room,
  cards,
  participants,
  actions,
  powerUps,
  isFacilitator,
  onTopicTimerControl,
  onTriggerPowerUp,
  onCreateAction,
  onToggleAction,
}: ActionStageProps) {
  const theme = RETRO_THEMES[room.theme];
  const [topicSec, setTopicSec] = useState(room.topicTimerRemainingSec);

  const [linkedCardId, setLinkedCardId] = useState<string>(cards[0]?.id || '');
  const [title, setTitle] = useState('');
  const [acceptanceCriteria, setAcceptanceCriteria] = useState('');
  const [dueDate, setDueDate] = useState(() => {
    const d = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    return d.toISOString().slice(0, 10);
  });
  const [selectedAssignees, setSelectedAssignees] = useState<string[]>(() =>
    participants[0] ? [participants[0].email] : [],
  );

  useEffect(() => {
    setTopicSec(room.topicTimerRemainingSec);
    if (!room.topicTimerRunning) return;
    const id = window.setInterval(() => {
      setTopicSec((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [room.topicTimerRemainingSec, room.topicTimerRunning, room.topicTimerUpdatedAt]);

  const toggleAssignee = (email: string) => {
    setSelectedAssignees((prev) =>
      prev.includes(email) ? prev.filter((e) => e !== email) : [...prev, email],
    );
  };

  const handleSubmitAction = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    onCreateAction({
      title: title.trim(),
      acceptanceCriteria: acceptanceCriteria.trim(),
      dueDate,
      assignees: selectedAssignees,
      linkedCardId: linkedCardId || null,
    });
    setTitle('');
    setAcceptanceCriteria('');
  };

  const participantMap = new Map(participants.map((p) => [p.email, p]));

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left: Ranked Topics + Topic Timer + Power-Ups */}
      <div className="lg:col-span-6 space-y-5">
        {/* Topic Timer & Power-Ups */}
        <section className="rounded-xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-zinc-900/90 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                Pauta em Discussão (Timer por Tópico)
              </div>
              <h2 className="text-sm font-bold text-zinc-900 dark:text-zinc-100 truncate mt-0.5">
                {room.topicTimerTitle || cards[0]?.content || 'Selecione um tópico abaixo'}
              </h2>
            </div>

            <div className="flex items-center gap-2">
              <div className="px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-950 font-mono text-base font-bold tabular-nums text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                <Clock size={14} className="text-amber-500" />
                <span>{formatSec(topicSec)}</span>
              </div>

              {isFacilitator && (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      onTopicTimerControl(room.topicTimerRunning ? 'pause' : 'start')
                    }
                    aria-label={room.topicTimerRunning ? 'Pausar timer do tópico' : 'Iniciar timer do tópico'}
                    className="h-9 w-9 inline-flex items-center justify-center rounded-lg border border-zinc-200 dark:border-white/10 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                  >
                    {room.topicTimerRunning ? <Pause size={14} /> : <Play size={14} />}
                  </button>
                  <button
                    type="button"
                    onClick={() => onTopicTimerControl('reset')}
                    aria-label="Resetar timer do tópico"
                    className="h-9 w-9 inline-flex items-center justify-center rounded-lg border border-zinc-200 dark:border-white/10 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                  >
                    <RotateCcw size={14} />
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="pt-3 border-t border-zinc-200 dark:border-white/[0.08]">
            <div className="text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-2 flex items-center gap-1.5">
              <Zap size={13} className="text-amber-500" />
              <span>Power-Ups da Discussão</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {POWER_UPS.map((pu) => (
                <button
                  key={pu.id}
                  type="button"
                  onClick={() => onTriggerPowerUp(pu.id)}
                  title={pu.effect}
                  className="py-1.5 px-3 rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-950 hover:border-amber-500/50 text-xs font-medium text-zinc-800 dark:text-zinc-200 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <Sparkles size={12} className="text-amber-500" />
                  <span>{pu.name}</span>
                </button>
              ))}
            </div>
            {powerUps.length > 0 && (
              <div className="mt-2.5 text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
                Último Power-Up: {powerUps[0].name} por {powerUps[0].triggeredBy}
              </div>
            )}
          </div>
        </section>

        {/* Ranked Cards List */}
        <section className="rounded-xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-zinc-900/90 p-5 space-y-3">
          <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
            Top Itens Priorizados por Votos
          </h3>

          {cards.length === 0 ? (
            <p className="text-xs text-zinc-500 dark:text-zinc-400 py-4">
              Nenhum card registrado ainda.
            </p>
          ) : (
            <div className="space-y-2.5">
              {cards.map((card, idx) => {
                const col = theme.columns.find((c) => c.id === card.columnId);
                const isActive = room.activeTopicCardId === card.id;
                return (
                  <div
                    key={card.id}
                    className={`rounded-lg border p-3.5 flex items-start justify-between gap-3 ${
                      isActive
                        ? 'border-amber-500/60 bg-amber-500/5'
                        : 'border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-950/60'
                    }`}
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400 font-mono">
                        <span className="font-bold text-zinc-900 dark:text-zinc-100">
                          #{idx + 1}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{card.voteCount} {card.voteCount === 1 ? 'voto' : 'votos'}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {col?.emoji} {col?.title}
                        </span>
                      </div>
                      <p className="text-sm text-zinc-900 dark:text-zinc-100">{card.content}</p>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {isFacilitator && (
                        <button
                          type="button"
                          onClick={() =>
                            onTopicTimerControl('select_topic', {
                              cardId: card.id,
                              title: card.content,
                              durationSec: 480,
                            })
                          }
                          className="py-1.5 px-2.5 rounded-lg border border-zinc-200 dark:border-white/15 bg-white dark:bg-zinc-900 text-[11px] font-semibold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 whitespace-nowrap"
                        >
                          Discutir (8m)
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setLinkedCardId(card.id)}
                        className={`py-1.5 px-2.5 rounded-lg text-[11px] font-semibold whitespace-nowrap transition-colors ${theme.accentBg}`}
                      >
                        Criar Ação
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Right: Action Item Creator (Multi-Assignee) & List */}
      <div className="lg:col-span-6 space-y-5">
        <section className="rounded-xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-zinc-900/90 p-5">
          <h2 className="text-base font-bold text-zinc-900 dark:text-zinc-100 mb-4">
            Novo Card de Ação
          </h2>

          <form onSubmit={handleSubmitAction} className="space-y-4">
            <div>
              <label
                htmlFor="action-topic"
                className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1"
              >
                Tópico vinculado
              </label>
              <select
                id="action-topic"
                value={linkedCardId}
                onChange={(e) => setLinkedCardId(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100"
              >
                <option value="">Ação geral da sprint</option>
                {cards.map((c) => (
                  <option key={c.id} value={c.id}>
                    ({c.voteCount}v) {c.content.slice(0, 70)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="action-title"
                className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1"
              >
                O que será feito?
              </label>
              <input
                id="action-title"
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ex.: Configurar retry com backoff no pipeline de integração"
                className={`w-full px-3 py-2 text-sm rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 ${theme.accentRing}`}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="action-criteria"
                  className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1"
                >
                  Critério de aceite
                </label>
                <input
                  id="action-criteria"
                  type="text"
                  value={acceptanceCriteria}
                  onChange={(e) => setAcceptanceCriteria(e.target.value)}
                  placeholder="Ex.: Zero flakiness em 15 execuções"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100"
                />
              </div>

              <div>
                <label
                  htmlFor="action-due"
                  className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1"
                >
                  Prazo
                </label>
                <input
                  id="action-due"
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100"
                />
              </div>
            </div>

            <div>
              <span className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-2">
                Responsáveis (selecione 1 ou mais participantes)
              </span>
              <div className="flex flex-wrap gap-2">
                {participants.map((p) => {
                  const selected = selectedAssignees.includes(p.email);
                  return (
                    <button
                      key={p.email}
                      type="button"
                      onClick={() => toggleAssignee(p.email)}
                      aria-pressed={selected}
                      className={`py-1.5 px-2.5 rounded-lg border text-xs font-medium inline-flex items-center gap-2 transition-colors ${
                        selected
                          ? `${theme.accentBorder} ${theme.accentSoftBg} ${theme.accentText}`
                          : 'border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-950 text-zinc-700 dark:text-zinc-300'
                      }`}
                    >
                      <AvatarIcon avatar={p.avatar} size="xs" />
                      <span>{p.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="submit"
              className={`w-full py-2.5 px-4 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${theme.accentBg}`}
            >
              <Plus size={15} />
              <span>Registrar Ação no Plano</span>
            </button>
          </form>
        </section>

        {/* Action Items List */}
        <section className="rounded-xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-zinc-900/90 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
              Plano de Ação ({actions.length})
            </h3>
            <span className="font-mono text-xs text-zinc-500 dark:text-zinc-400">
              {actions.filter((a) => a.completed).length}/{actions.length} concluídas
            </span>
          </div>

          {actions.length === 0 ? (
            <div className="py-6 text-center text-xs text-zinc-500 dark:text-zinc-400 border border-dashed border-zinc-200 dark:border-white/10 rounded-lg">
              Nenhuma ação definida ainda. Crie ações concretas com responsáveis acima.
            </div>
          ) : (
            <div className="space-y-2.5">
              {actions.map((act) => (
                <div
                  key={act.id}
                  data-testid={`action-item-${act.id}`}
                  className="rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-950/70 p-3.5 space-y-2"
                >
                  <div className="flex items-start gap-2.5">
                    <button
                      type="button"
                      onClick={() => onToggleAction(act.id)}
                      aria-label={`Marcar ação ${act.title} como ${act.completed ? 'pendente' : 'concluída'}`}
                      className={`mt-0.5 shrink-0 ${theme.accentText}`}
                    >
                      {act.completed ? <CheckSquare size={16} /> : <Square size={16} />}
                    </button>
                    <div className="flex-1 min-w-0">
                      <div
                        className={`text-sm font-semibold ${
                          act.completed
                            ? 'line-through text-zinc-400'
                            : 'text-zinc-900 dark:text-zinc-100'
                        }`}
                      >
                        {act.title}
                      </div>
                      {act.acceptanceCriteria && (
                        <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                          Aceite: {act.acceptanceCriteria}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-zinc-200/70 dark:border-white/[0.06] text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      {act.assignees.map((email) => {
                        const part = participantMap.get(email);
                        return (
                          <span
                            key={email}
                            className="inline-flex items-center gap-1.5 text-zinc-700 dark:text-zinc-300"
                          >
                            <AvatarIcon avatar={part?.avatar ?? 'terminal'} size="xs" />
                            <span>{part?.name ?? email.split('@')[0]}</span>
                          </span>
                        );
                      })}
                    </div>
                    <span className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                      Prazo: {act.dueDate || 'Próxima Sprint'}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
