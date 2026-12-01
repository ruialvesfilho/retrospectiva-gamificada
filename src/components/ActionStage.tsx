import { useState } from 'react';
import {
  CheckSquare,
  Clock,
  Layers,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Square,
} from 'lucide-react';
import { useCountdownTimer } from '../hooks/useCountdownTimer';
import { RETRO_THEMES } from '../shared/retroThemes';
import { selectActionTopics } from '../shared/retroLogic';
import type {
  ActionItemRecord,
  CardRecord,
  ClusterRecord,
  KudosRecord,
  ParticipantRecord,
  RoomMetadata,
  VoteTargetRecord,
} from '../shared/retroTypes';
import { AvatarIcon } from './AvatarIcon';
import { TimerAlertBanner } from './TimerAlertBanner';
import { ThemeHookGraphic } from './ThemeVisuals';

interface ActionStageProps {
  room: RoomMetadata;
  cards: CardRecord[];
  clusters: ClusterRecord[];
  participants: ParticipantRecord[];
  actions: ActionItemRecord[];
  voteTargets: VoteTargetRecord[];
  kudos?: KudosRecord[];
  isFacilitator: boolean;
  onTopicTimerControl: (
    action: 'start' | 'pause' | 'reset' | 'select_topic',
    payload?: {
      cardId?: string | null;
      clusterId?: string | null;
      title?: string | null;
      durationSec?: number;
    },
  ) => void;
  onCreateAction: (payload: {
    title: string;
    dueDate: string;
    assignees: string[];
    linkedCardId: string | null;
    linkedClusterId: string | null;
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
  clusters,
  participants,
  actions,
  voteTargets,
  kudos = [],
  isFacilitator,
  onTopicTimerControl,
  onCreateAction,
  onToggleAction,
}: ActionStageProps) {
  const theme = RETRO_THEMES[room.theme];
  const topicSec = useCountdownTimer({
    remainingSec: room.topicTimerRemainingSec,
    running: room.topicTimerRunning,
    updatedAt: room.topicTimerUpdatedAt,
    alertLevel: room.topicAlertLevel,
  });
  const topicAlertLevel = room.topicAlertLevel;

  // Only topics that received at least one vote make it to the action agenda.
  const topicSelection = selectActionTopics({ cards, clusters, voteTargets });

  // Topic link selection: a group (cluster), an ungrouped card, or sprint-wide.
  const [linkedTopic, setLinkedTopic] = useState<string>(() => {
    const firstCluster = topicSelection.clusters[0];
    if (firstCluster) return `cluster:${firstCluster.cluster.id}`;
    const firstCard = topicSelection.cards[0];
    if (firstCard) return `card:${firstCard.id}`;
    return '';
  });
  const [title, setTitle] = useState('');
  const [dueDate, setDueDate] = useState(() => {
    const d = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    return d.toISOString().slice(0, 10);
  });
  const [selectedAssignees, setSelectedAssignees] = useState<string[]>(() =>
    participants[0] ? [participants[0].email] : [],
  );

  const toggleAssignee = (email: string) => {
    setSelectedAssignees((prev) =>
      prev.includes(email) ? prev.filter((e) => e !== email) : [...prev, email],
    );
  };

  const handleSubmitAction = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const [linkType, linkId] = linkedTopic.split(':');
    onCreateAction({
      title: title.trim(),
      dueDate,
      assignees: selectedAssignees,
      linkedClusterId: linkType === 'cluster' && linkId ? linkId : null,
      linkedCardId: linkType === 'card' && linkId ? linkId : null,
    });
    setTitle('');
  };

  const participantMap = new Map(participants.map((p) => [p.email, p]));
  const groupedClusters = topicSelection.clusters;
  const ungroupedCards = topicSelection.cards;
  // Vote totals for ungrouped cards, sourced from the server-computed targets.
  const cardVoteTotals = new Map<string, number>();
  for (const target of voteTargets) {
    if (target.type === 'card') cardVoteTotals.set(target.id, target.voteCount);
  }

  return (
    <div className="space-y-4">
      {theme.hookTitle && (
        <ThemeHookGraphic themeId={room.theme} cards={cards} actions={actions} kudos={kudos} />
      )}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Ranked Topics + Topic Timer */}
        <div className="lg:col-span-6 space-y-5">
          {/* Topic Timer */}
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
                <div
                  className={`px-3 py-1.5 rounded-lg border font-mono text-base font-bold tabular-nums flex items-center gap-2 ${topicAlertLevel === 'finished'
                    ? 'border-rose-600/70 bg-rose-500/10 text-rose-600 dark:text-rose-300 animate-alert-urgency'
                    : topicAlertLevel === 'urgency'
                      ? 'border-rose-500/60 bg-rose-500/5 text-rose-600 dark:text-rose-300 animate-alert-urgency'
                      : topicAlertLevel === 'warning'
                        ? 'border-amber-500/60 bg-amber-500/5 text-amber-600 dark:text-amber-300 animate-alert-warning'
                        : 'border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100'
                    }`}
                >
                  <Clock
                    size={14}
                    className={
                      topicAlertLevel === 'none' ? 'text-amber-500' : 'text-rose-500'
                    }
                  />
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

            {topicAlertLevel !== 'none' && (
              <TimerAlertBanner
                level={topicAlertLevel}
                timer="topic"
                remainingSec={topicSec}
              />
            )}
          </section>

          {/* Ranked Topics (groups + ungrouped cards) */}
          <section className="rounded-xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-zinc-900/90 p-5 space-y-3">
            <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
              Tópicos Priorizados por Votos
            </h3>

            {!topicSelection.hasVotedTopics ? (
              <p className="text-xs text-zinc-500 dark:text-zinc-400 py-4">
                Nenhum tópico recebeu votos nesta retrospectiva. A pauta de discussão
                considera apenas tópicos com pelo menos 1 voto.
              </p>
            ) : (
              <div className="space-y-2.5">
                {groupedClusters.map(({ cluster, members, voteTotal }) => {
                  const col = theme.columns.find((c) => c.id === cluster.columnId);
                  const isActive = room.activeTopicClusterId === cluster.id;
                  return (
                    <div
                      key={`cluster-${cluster.id}`}
                      data-testid={`topic-cluster-${cluster.id}`}
                      className={`rounded-lg border p-3.5 space-y-2 ${isActive
                        ? 'border-amber-500/60 bg-amber-500/5'
                        : 'border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-950/60'
                        }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400 font-mono">
                            <Layers size={12} />
                            <span>{voteTotal} {voteTotal === 1 ? 'voto' : 'votos'}</span>
                            <span aria-hidden="true">·</span>
                            <span>{col?.emoji} {col?.title}</span>
                            <span aria-hidden="true">·</span>
                            <span>{members.length} cards</span>
                          </div>
                          <p className={`text-sm font-semibold ${theme.accentText}`}>{cluster.title}</p>
                          <ul className="space-y-0.5">
                            {members.map((c) => (
                              <li
                                key={c.id}
                                className="text-xs text-zinc-600 dark:text-zinc-300 pl-2 border-l border-zinc-200 dark:border-white/10"
                              >
                                {c.content}
                              </li>
                            ))}
                          </ul>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {isFacilitator && (
                            <button
                              type="button"
                              onClick={() =>
                                onTopicTimerControl('select_topic', {
                                  clusterId: cluster.id,
                                  title: cluster.title,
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
                            onClick={() => setLinkedTopic(`cluster:${cluster.id}`)}
                            className={`py-1.5 px-2.5 rounded-lg text-[11px] font-semibold whitespace-nowrap transition-colors ${theme.accentBg}`}
                          >
                            Criar Ação
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}

                {ungroupedCards.map((card) => {
                  const col = theme.columns.find((c) => c.id === card.columnId);
                  const isActive = room.activeTopicCardId === card.id;
                  return (
                    <div
                      key={`card-${card.id}`}
                      data-testid={`topic-card-${card.id}`}
                      className={`rounded-lg border p-3.5 flex items-start justify-between gap-3 ${isActive
                        ? 'border-amber-500/60 bg-amber-500/5'
                        : 'border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-950/60'
                        }`}
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400 font-mono">
                          <span>{cardVoteTotals.get(card.id) ?? 0} {(cardVoteTotals.get(card.id) ?? 0) === 1 ? 'voto' : 'votos'}</span>
                          <span aria-hidden="true">·</span>
                          <span>{col?.emoji} {col?.title}</span>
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
                          onClick={() => setLinkedTopic(`card:${card.id}`)}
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
                  value={linkedTopic}
                  onChange={(e) => setLinkedTopic(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100"
                >
                  <option value="">Ação geral da sprint</option>
                  {groupedClusters.length > 0 && (
                    <optgroup label="Grupos">
                      {groupedClusters.map(({ cluster, voteTotal }) => (
                        <option key={cluster.id} value={`cluster:${cluster.id}`}>
                          ({voteTotal}v) {cluster.title}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {ungroupedCards.length > 0 && (
                    <optgroup label="Cards individuais">
                      {ungroupedCards.map((c) => (
                        <option key={c.id} value={`card:${c.id}`}>
                          ({cardVoteTotals.get(c.id) ?? 0}v) {c.content.slice(0, 70)}
                        </option>
                      ))}
                    </optgroup>
                  )}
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
                        className={`py-1.5 px-2.5 rounded-lg border text-xs font-medium inline-flex items-center gap-2 transition-colors ${selected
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
                🎯 Plano de Ação ({actions.length})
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
                          className={`text-sm font-semibold ${act.completed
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
                        <span className="inline-flex items-center gap-1.5 text-zinc-600 dark:text-zinc-400">
                          <Layers size={12} className={theme.accentText} />
                          <span className="truncate max-w-[220px]">
                            {act.topicLabel ? act.topicLabel : 'Ação geral da sprint'}
                          </span>
                        </span>
                        <span aria-hidden="true" className="text-zinc-400">·</span>
                        {act.assignees.length === 0 && (
                          <span className="text-zinc-500 dark:text-zinc-400">Sem responsáveis</span>
                        )}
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
    </div>
  );
}
