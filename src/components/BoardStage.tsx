import { useState } from 'react';
import {
  DndContext,
  type DragEndEvent,
  DragOverlay,
  type DragStartEvent,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import { EyeOff, GripVertical, Layers, Plus, Trash2, Unlink } from 'lucide-react';
import { RETRO_THEMES } from '../shared/retroThemes';
import type {
  ActionItemRecord,
  CardRecord,
  ClusterRecord,
  KudosRecord,
  ParticipantStatus,
  StageNumber,
  ThemeId,
  UserProfile,
} from '../shared/retroTypes';
import { AvatarIcon } from './AvatarIcon';
import { ColumnDistributionChart, ThemeHookGraphic } from './ThemeVisuals';

interface BoardStageProps {
  stage: StageNumber;
  themeId: ThemeId;
  currentUser: UserProfile;
  isFacilitator: boolean;
  cards: CardRecord[];
  clusters: ClusterRecord[];
  actions?: ActionItemRecord[];
  kudos?: KudosRecord[];
  onCreateCard: (columnId: string, content: string) => void;
  onDeleteCard: (cardId: string) => void;
  onMoveOrClusterCard: (payload: {
    cardId: string;
    targetColumnId: string;
    targetClusterId?: string | null;
    mergeWithCardId?: string | null;
  }) => void;
  onRenameCluster: (clusterId: string, title: string) => void;
  onUngroupCard: (cardId: string) => void;
  onStatusChange: (status: ParticipantStatus) => void;
}

function DraggableCard({
  card,
  canDrag,
  canDelete,
  inCluster,
  otherCardsInRoom,
  onDelete,
  onUngroup,
  onQuickClusterWith,
}: {
  card: CardRecord;
  canDrag: boolean;
  canDelete: boolean;
  inCluster: boolean;
  otherCardsInRoom: CardRecord[];
  onDelete: (cardId: string) => void;
  onUngroup: (cardId: string) => void;
  onQuickClusterWith: (cardId: string, targetCardId: string, targetColumnId: string) => void;
}) {
  const { attributes, listeners, setNodeRef: setDragRef, transform, isDragging } = useDraggable({
    id: `card:${card.id}`,
    disabled: !canDrag,
    data: { card },
  });

  const { setNodeRef: setDropRef, isOver } = useDroppable({
    id: `merge:${card.id}`,
    disabled: !canDrag,
    data: { targetCard: card },
  });

  const style = transform
    ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` }
    : undefined;

  if (card.redacted) {
    return (
      <div className="rounded-lg border border-dashed border-zinc-300 dark:border-white/15 bg-zinc-100/70 dark:bg-zinc-950/60 p-3.5 space-y-2 select-none">
        <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
          <span className="inline-flex items-center gap-1.5 font-mono">
            <EyeOff size={13} />
            Carta oculta até a revelação
          </span>
        </div>
        <div className="h-3 w-4/5 rounded bg-zinc-200 dark:bg-zinc-800" />
        <div className="h-3 w-3/5 rounded bg-zinc-200 dark:bg-zinc-800" />
      </div>
    );
  }

  return (
    <div
      ref={(node) => {
        setDragRef(node);
        setDropRef(node);
      }}
      style={style}
      data-testid={`retro-card-${card.id}`}
      className={`rounded-lg border p-3.5 transition-colors bg-white dark:bg-zinc-950/90 ${isOver
        ? 'border-emerald-500 ring-2 ring-emerald-500/30'
        : 'border-zinc-200 dark:border-white/10'
        } ${isDragging ? 'opacity-40' : ''}`}
    >
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm text-zinc-900 dark:text-zinc-100 leading-relaxed break-words flex-1">
          {card.content}
        </p>

        {canDrag && (
          <button
            type="button"
            {...attributes}
            {...listeners}
            aria-label={`Arrastar card ${card.content.slice(0, 24)}`}
            className="p-1 rounded text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-grab active:cursor-grabbing shrink-0"
          >
            <GripVertical size={14} />
          </button>
        )}
      </div>

      <div className="mt-3 pt-2 border-t border-zinc-100 dark:border-white/[0.06] flex items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400">
        <div className="flex items-center gap-1.5 min-w-0">
          <AvatarIcon avatar={card.authorAvatar} size="xs" />
          <span className="truncate">{card.authorName}</span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {canDrag && !inCluster && otherCardsInRoom.length > 0 && (
            <select
              aria-label={`Agrupar card ${card.content.slice(0, 20)} com outro card`}
              value=""
              onChange={(e) => {
                const targetId = e.target.value;
                const target = otherCardsInRoom.find((c) => c.id === targetId);
                if (target) {
                  onQuickClusterWith(card.id, target.id, target.columnId);
                }
              }}
              className="max-w-[110px] px-1.5 py-0.5 text-[11px] rounded border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300"
            >
              <option value="">Agrupar...</option>
              {otherCardsInRoom.map((other) => (
                <option key={other.id} value={other.id}>
                  {other.content.slice(0, 28)}
                </option>
              ))}
            </select>
          )}

          {inCluster && canDrag && (
            <button
              type="button"
              onClick={() => onUngroup(card.id)}
              aria-label={`Desagrupar card ${card.content.slice(0, 20)}`}
              className="p-1 rounded hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
            >
              <Unlink size={13} />
            </button>
          )}

          {canDelete && (
            <button
              type="button"
              onClick={() => onDelete(card.id)}
              aria-label={`Excluir card ${card.content.slice(0, 20)}`}
              className="p-1 rounded hover:bg-rose-500/10 text-zinc-400 hover:text-rose-500"
            >
              <Trash2 size={13} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function DroppableColumn({
  columnId,
  highlightClass,
  children,
}: {
  columnId: string;
  highlightClass: string;
  children: React.ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: `col:${columnId}`,
    data: { columnId },
  });

  return (
    <div
      ref={setNodeRef}
      className={`flex-1 flex flex-col gap-3 rounded-lg transition-colors ${isOver ? `${highlightClass} p-1 -m-1` : ''
        }`}
    >
      {children}
    </div>
  );
}

export function BoardStage({
  stage,
  themeId,
  currentUser,
  isFacilitator,
  cards,
  clusters,
  actions = [],
  kudos = [],
  onCreateCard,
  onDeleteCard,
  onMoveOrClusterCard,
  onRenameCluster,
  onUngroupCard,
  onStatusChange,
}: BoardStageProps) {
  const theme = RETRO_THEMES[themeId];
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [editingClusterId, setEditingClusterId] = useState<string | null>(null);
  const [clusterTitleDraft, setClusterTitleDraft] = useState('');
  const [activeDragCard, setActiveDragCard] = useState<CardRecord | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    }),
  );

  const canDrag = stage === 3;
  const columnCount = theme.columns.length;
  const colsGridClass =
    columnCount >= 4
      ? 'grid-cols-1 md:grid-cols-2 xl:grid-cols-4'
      : columnCount === 3
        ? 'grid-cols-1 md:grid-cols-3'
        : 'grid-cols-1 md:grid-cols-2';
  // A two-column board is narrower by design, so it is centered instead of
  // stretching the cards across the full width of wide screens.
  const colsWrapperClass = columnCount === 2 ? 'mx-auto w-full max-w-4xl' : '';

  const handleSubmitDraft = (columnId: string, e: React.FormEvent) => {
    e.preventDefault();
    const text = (drafts[columnId] || '').trim();
    if (!text) return;
    onCreateCard(columnId, text);
    setDrafts((prev) => ({ ...prev, [columnId]: '' }));
    onStatusChange('idle');
  };

  const handleDragStart = (event: DragStartEvent) => {
    const card = event.active.data.current?.card as CardRecord | undefined;
    if (card) setActiveDragCard(card);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    setActiveDragCard(null);
    const { active, over } = event;
    if (!over) return;

    const draggedCard = active.data.current?.card as CardRecord | undefined;
    if (!draggedCard) return;

    const overId = String(over.id);
    if (overId.startsWith('merge:')) {
      const targetCard = over.data.current?.targetCard as CardRecord | undefined;
      if (targetCard && targetCard.id !== draggedCard.id) {
        onMoveOrClusterCard({
          cardId: draggedCard.id,
          targetColumnId: targetCard.columnId,
          mergeWithCardId: targetCard.id,
        });
      }
      return;
    }

    if (overId.startsWith('col:')) {
      const targetColumnId = overId.slice('col:'.length);
      if (draggedCard.columnId !== targetColumnId || draggedCard.clusterId !== null) {
        onMoveOrClusterCard({
          cardId: draggedCard.id,
          targetColumnId,
          targetClusterId: null,
        });
      }
    }
  };

  return (
    <div className="space-y-4">
      {theme.hookTitle && (
        <ThemeHookGraphic themeId={themeId} cards={cards} actions={actions} kudos={kudos} />
      )}
      {stage === 2 && (
        <div className={`rounded-xl border ${theme.accentBorder} bg-white dark:bg-zinc-900/90 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-600 dark:text-zinc-300`}>
          <div className="flex items-center gap-2">
            <EyeOff size={14} className={theme.accentText} />
            <span>
              <strong>Modo Escrita Silenciosa:</strong> Apenas seus próprios cards estão visíveis para você. Cards de colegas permanecem protegidos no servidor até a Etapa 3.
            </span>
          </div>
          <span className="font-mono text-zinc-500 dark:text-zinc-400">
            Total na sala: {cards.length} cards
          </span>
        </div>
      )}

      {stage === 3 && cards.length > 0 && (
        <section className="rounded-xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-zinc-900/90 p-4">
          <ColumnDistributionChart themeId={themeId} cards={cards} showVotes={false} />
        </section>
      )}

      <DndContext sensors={sensors} onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
        <div className={`grid ${colsGridClass} gap-5 items-start ${colsWrapperClass}`}>
          {theme.columns.map((col) => {
            const colCards = cards.filter((c) => c.columnId === col.id);
            const colClusters = clusters.filter((cl) => cl.columnId === col.id);
            const unclusteredCards = colCards.filter((c) => !c.clusterId);
            const visibleOtherCards = cards.filter(
              (c) => !c.redacted && c.columnId === col.id,
            );

            return (
              <section
                key={col.id}
                data-testid={`board-column-${col.id}`}
                className="rounded-xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-zinc-900/80 overflow-hidden flex flex-col"
              >
                <div className={`px-4 py-3.5 border-b border-zinc-200 dark:border-white/[0.08] ${col.accentBg} flex items-start justify-between gap-2`}>
                  <div>
                    <h2 className={`text-sm font-bold flex items-center gap-2 ${col.accentText} ${theme.headingClass ?? ''}`}>
                      <span>{col.emoji}</span>
                      <span>{col.title}</span>
                    </h2>
                    <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
                      {col.subtitle}
                    </p>
                  </div>
                  <span className="font-mono text-xs font-semibold tabular-nums text-zinc-700 dark:text-zinc-300">
                    {colCards.length}
                  </span>
                </div>

                <div className="p-4 flex flex-col gap-4">
                  {/* Add Card Form */}
                  <form onSubmit={(e) => handleSubmitDraft(col.id, e)} className="space-y-2">
                    <textarea
                      rows={2}
                      value={drafts[col.id] || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        setDrafts((prev) => ({ ...prev, [col.id]: val }));
                        onStatusChange(val.trim() ? 'typing' : 'idle');
                      }}
                      placeholder={`Adicionar em ${col.title}...`}
                      aria-label={`Novo card em ${col.title}`}
                      className={`w-full px-3 py-2 text-xs rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 resize-none focus:outline-none focus:ring-2 ${theme.accentRing}`}
                    />
                    <button
                      type="submit"
                      className={`w-full py-1.5 px-3 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${theme.accentBg}`}
                    >
                      <Plus size={13} />
                      <span>Adicionar Card</span>
                    </button>
                  </form>

                  {/* Cards & Clusters */}
                  <DroppableColumn columnId={col.id} highlightClass={`${theme.accentSoftBg} ring-1 ${theme.accentBorder}`}>
                    {/* Render Clusters first */}
                    {colClusters.map((cluster) => {
                      const clusterCards = colCards.filter((c) => c.clusterId === cluster.id);
                      if (clusterCards.length === 0) return null;
                      const isEditing = editingClusterId === cluster.id;

                      return (
                        <div
                          key={cluster.id}
                          data-testid={`cluster-${cluster.id}`}
                          className={`rounded-lg border ${col.accentBorder} ${col.accentBg} p-3 space-y-2.5`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            {isEditing ? (
                              <form
                                onSubmit={(e) => {
                                  e.preventDefault();
                                  onRenameCluster(cluster.id, clusterTitleDraft);
                                  setEditingClusterId(null);
                                }}
                                className="flex-1 flex gap-1.5"
                              >
                                <input
                                  type="text"
                                  autoFocus
                                  value={clusterTitleDraft}
                                  onChange={(e) => setClusterTitleDraft(e.target.value)}
                                  className="flex-1 px-2 py-1 text-xs font-semibold rounded border border-zinc-300 dark:border-white/20 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100"
                                />
                                <button
                                  type="submit"
                                  className="px-2 py-1 rounded bg-emerald-600 text-white text-[11px] font-semibold"
                                >
                                  Salvar
                                </button>
                              </form>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingClusterId(cluster.id);
                                  setClusterTitleDraft(cluster.title);
                                }}
                                className={`text-xs font-bold flex items-center gap-1.5 text-left ${col.accentText} hover:underline`}
                              >
                                <Layers size={13} />
                                <span>{cluster.title}</span>
                                <span className="font-mono opacity-75">({clusterCards.length})</span>
                              </button>
                            )}
                          </div>

                          <div className="space-y-2">
                            {clusterCards.map((card) => (
                              <DraggableCard
                                key={card.id}
                                card={card}
                                canDrag={canDrag}
                                canDelete={
                                  card.authorEmail === currentUser.email || isFacilitator
                                }
                                inCluster={true}
                                otherCardsInRoom={[]}
                                onDelete={onDeleteCard}
                                onUngroup={onUngroupCard}
                                onQuickClusterWith={(cid, targetId, targetCol) =>
                                  onMoveOrClusterCard({
                                    cardId: cid,
                                    targetColumnId: targetCol,
                                    mergeWithCardId: targetId,
                                  })
                                }
                              />
                            ))}
                          </div>
                        </div>
                      );
                    })}

                    {/* Unclustered Cards */}
                    {unclusteredCards.map((card) => (
                      <DraggableCard
                        key={card.id}
                        card={card}
                        canDrag={canDrag}
                        canDelete={card.authorEmail === currentUser.email || isFacilitator}
                        inCluster={false}
                        otherCardsInRoom={visibleOtherCards.filter((c) => c.id !== card.id)}
                        onDelete={onDeleteCard}
                        onUngroup={onUngroupCard}
                        onQuickClusterWith={(cid, targetId, targetCol) =>
                          onMoveOrClusterCard({
                            cardId: cid,
                            targetColumnId: targetCol,
                            mergeWithCardId: targetId,
                          })
                        }
                      />
                    ))}

                    {colCards.length === 0 && (
                      <div className="py-6 text-center text-xs text-zinc-400 border border-dashed border-zinc-200 dark:border-white/10 rounded-lg">
                        Nenhum card nesta coluna ainda.
                      </div>
                    )}
                  </DroppableColumn>
                </div>
              </section>
            );
          })}
        </div>

        <DragOverlay>
          {activeDragCard ? (
            <div className={`rounded-lg border ${theme.accentBorder} bg-white dark:bg-zinc-900 p-3.5 shadow-xl max-w-xs text-sm text-zinc-900 dark:text-zinc-100`}>
              {activeDragCard.content}
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>
    </div>
  );
}
