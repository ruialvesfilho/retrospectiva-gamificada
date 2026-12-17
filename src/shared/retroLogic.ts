import type {
  ActionItemRecord,
  AlertLevel,
  AlertThresholds,
  BadgeAward,
  CardRecord,
  ClusterRecord,
  KudosRecord,
  ParticipantRecord,
  ParticipantStatus,
  PacingResult,
  RoomMetadata,
  RotiRecord,
  StageNumber,
  ThemeHookMetrics,
  ThemeId,
  VoteTargetRecord,
} from './retroTypes.ts';
import { RETRO_THEMES, STAGES } from './retroThemes.ts';
import type { StageDefinition } from './retroThemes.ts';

export interface EmailValidationResult {
  valid: boolean;
  normalizedEmail: string;
  domain: string;
  error?: string;
}

/** Duration of the post-closure thank-you countdown, in seconds. */
export const CLOSURE_COUNTDOWN_SECONDS = 10;

/** Default alert thresholds per timer kind. */
export const DEFAULT_ROOM_THRESHOLDS: AlertThresholds = {
  warningSec: 300,
  urgencySec: 60,
  finishedSec: 0,
};

export const DEFAULT_TOPIC_THRESHOLDS: AlertThresholds = {
  warningSec: 60,
  urgencySec: 30,
  finishedSec: 0,
};

const ALERT_LEVEL_RANK: Record<AlertLevel, number> = {
  none: 0,
  warning: 1,
  urgency: 2,
  finished: 3,
};

export function alertLevelRank(level: AlertLevel): number {
  return ALERT_LEVEL_RANK[level] ?? 0;
}

/**
 * Highest alert level crossed for the current remaining time, never regressing
 * below `lastLevel`. Returns 'none' when nothing new should fire, which is what
 * makes repeated ticks idempotent.
 */
export function resolveAlertLevel(
  remainingSec: number,
  thresholds: AlertThresholds,
  lastLevel: AlertLevel = 'none',
): AlertLevel {
  const safeRemaining = Math.max(0, Math.floor(remainingSec));
  let crossed: AlertLevel = 'none';

  if (safeRemaining <= thresholds.finishedSec) {
    crossed = 'finished';
  } else if (safeRemaining <= thresholds.urgencySec) {
    crossed = 'urgency';
  } else if (safeRemaining <= thresholds.warningSec) {
    crossed = 'warning';
  }

  return alertLevelRank(crossed) > alertLevelRank(lastLevel) ? crossed : 'none';
}

/**
 * Highest alert level actually warranted by `remainingSec` for `thresholds`.
 * Unlike `resolveAlertLevel` this never suppresses on `lastLevel`: it answers
 * "which level is true right now?", which is what a client joining mid-countdown
 * needs so it does not replay an alert that has already passed.
 */
export function levelForRemaining(remainingSec: number, thresholds: AlertThresholds): AlertLevel {
  const safeRemaining = Math.max(0, Math.floor(remainingSec));
  if (safeRemaining <= thresholds.finishedSec) return 'finished';
  if (safeRemaining <= thresholds.urgencySec) return 'urgency';
  if (safeRemaining <= thresholds.warningSec) return 'warning';
  return 'none';
}

/**
 * Downgrades a persisted alert level that the current remaining time no longer
 * justifies. This is what stops a restarted timer (or a late joiner) from
 * showing an alert banner for a threshold that is not actually crossed.
 */
export function normalizeAlertLevel(
  remainingSec: number,
  thresholds: AlertThresholds,
  persistedLevel: AlertLevel,
): AlertLevel {
  const warranted = levelForRemaining(remainingSec, thresholds);
  return alertLevelRank(persistedLevel) <= alertLevelRank(warranted) ? persistedLevel : warranted;
}

/**
 * Compare session progress against the stage budget. `stageElapsedSec` is the
 * time spent in the current stage; `elapsedSec` is the total session time.
 * Pure so it can be exhaustively unit-tested.
 *
 * Pacing is driven by the slack against the cumulative budget through the
 * current stage, with the current stage's own overrun treated separately. This
 * makes both "ahead" (time to spare) and "behind" (stage overrun) reachable.
 */
export function computeSessionPacing(input: {
  elapsedSec: number;
  currentStage: StageNumber;
  stageElapsedSec: number;
  stages: ReadonlyArray<{ number: number; durationMin: number }>;
  tolerancePct?: number;
}): PacingResult {
  const { elapsedSec, currentStage, stageElapsedSec, stages } = input;
  const tolerancePct = input.tolerancePct ?? 15;

  const budgetBeforeCurrentSec = stages
    .filter((s) => s.number < currentStage)
    .reduce((sum, s) => sum + s.durationMin * 60, 0);
  const currentStageBudgetSec =
    (stages.find((s) => s.number === currentStage)?.durationMin ?? 0) * 60;
  const cumulativeBudgetSec = budgetBeforeCurrentSec + currentStageBudgetSec;

  // Positive = time to spare against the cumulative budget; negative = over.
  const deltaSec = Math.round(cumulativeBudgetSec - elapsedSec);
  const toleranceSec = Math.max(60, Math.round((cumulativeBudgetSec * tolerancePct) / 100));

  const stageOverBySec = Math.max(0, Math.round(stageElapsedSec - currentStageBudgetSec));

  let pacing: PacingResult['pacing'];
  if (stageOverBySec > toleranceSec || deltaSec < -toleranceSec) {
    pacing = 'behind';
  } else if (stageOverBySec > 0) {
    pacing = 'at_risk';
  } else if (deltaSec > toleranceSec) {
    pacing = 'ahead';
  } else {
    pacing = 'on_pace';
  }

  return {
    pacing,
    deltaSec,
    stageOverBudget: stageOverBySec > 0,
    stageOverBySec,
  };
}

/** Parse persisted alert thresholds, falling back to the defaults. */
export function parseAlertThresholds(raw: string | null | undefined, fallback: AlertThresholds): AlertThresholds {
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw) as Partial<AlertThresholds>;
    const warningSec = Number(parsed.warningSec);
    const urgencySec = Number(parsed.urgencySec);
    if (!Number.isFinite(warningSec) || !Number.isFinite(urgencySec)) return fallback;
    if (warningSec <= 0 || urgencySec < 0 || urgencySec >= warningSec) return fallback;
    return { warningSec, urgencySec, finishedSec: 0 };
  } catch {
    return fallback;
  }
}

/**
 * Remaining seconds of the closure countdown for a client that received (or
 * joined after) a `room:closed` broadcast. Keeps late joiners in sync with the
 * facilitator's original timestamp instead of restarting a fresh countdown.
 */
export function computeClosureCountdown(closedAt: string, nowMs: number = Date.now()): number {
  const closedMs = Date.parse(closedAt);
  if (Number.isNaN(closedMs)) return CLOSURE_COUNTDOWN_SECONDS;
  const elapsedSec = Math.max(0, Math.floor((nowMs - closedMs) / 1000));
  return Math.max(0, CLOSURE_COUNTDOWN_SECONDS - elapsedSec);
}

/**
 * Stage-budget alert: fires once per stage, only after the stage has run past
 * its own `durationMin`. Returns `null` when nothing new should be announced,
 * which makes repeated ticks idempotent.
 */
export function evaluateStageBudgetAlert(input: {
  currentStage: StageNumber;
  stageElapsedSec: number;
  stages: ReadonlyArray<{ number: number; durationMin: number }>;
  lastAlertedStage: StageNumber | null;
  enabled?: boolean;
}): { stage: StageNumber; overBySec: number; budgetSec: number } | null {
  const { currentStage, stageElapsedSec, stages, lastAlertedStage } = input;
  if (input.enabled === false) return null;
  if (lastAlertedStage === currentStage) return null;

  const budgetSec = (stages.find((s) => s.number === currentStage)?.durationMin ?? 0) * 60;
  if (budgetSec <= 0) return null;

  const overBySec = Math.floor(stageElapsedSec) - budgetSec;
  if (overBySec <= 0) return null;

  return { stage: currentStage, overBySec, budgetSec };
}

/**
 * Reconcile the displayed remaining time with the server clock. `remaining` is
 * the value the server persisted when the timer was last touched, `updatedAt`
 * is that moment in epoch ms. Background tabs throttle local intervals, so
 * recomputing from the anchor on every snapshot (and on `visibilitychange`)
 * removes the accumulated drift.
 */
export function reconcileRemaining(
  remaining: number,
  running: boolean,
  updatedAt: number,
  nowMs: number = Date.now(),
): number {
  const safeRemaining = Math.max(0, Math.floor(remaining));
  if (!running || !updatedAt) return safeRemaining;
  const elapsedSec = Math.max(0, Math.floor((nowMs - updatedAt) / 1000));
  return Math.max(0, safeRemaining - elapsedSec);
}

export function validateCorporateEmail(
  rawEmail: string,
  allowedDomainConfig: string,
): EmailValidationResult {
  const normalized = rawEmail.trim().toLowerCase();
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  if (!emailRegex.test(normalized)) {
    return {
      valid: false,
      normalizedEmail: normalized,
      domain: '',
      error: 'Informe um endereço de e-mail corporativo válido.',
    };
  }

  const atIdx = normalized.lastIndexOf('@');
  const domain = normalized.slice(atIdx + 1);
  const allowedDomains = allowedDomainConfig
    .split(',')
    .map((d) => d.trim().toLowerCase().replace(/^@/, ''))
    .filter(Boolean);

  if (allowedDomains.length > 0 && !allowedDomains.includes(domain)) {
    return {
      valid: false,
      normalizedEmail: normalized,
      domain,
      error: `Acesso restrito ao domínio corporativo (@${allowedDomains.join(', @')}).`,
    };
  }

  return {
    valid: true,
    normalizedEmail: normalized,
    domain,
  };
}

export interface BossHpInput {
  cardCount: number;
  clusterCount: number;
  totalVotes: number;
  actionCount: number;
  rotiCount: number;
  stage: StageNumber;
  powerUpDamage: number;
  streakMultiplier: number;
  maxHp?: number;
}

export function computeBossHp(input: BossHpInput): {
  hp: number;
  maxHp: number;
  defeated: boolean;
  damageDealt: number;
} {
  const maxHp = input.maxHp ?? 100;
  if (input.stage === 6 && (input.actionCount > 0 || input.rotiCount > 0)) {
    return { hp: 0, maxHp, defeated: true, damageDealt: maxHp };
  }

  const rawDamage =
    input.cardCount * 3 +
    input.clusterCount * 5 +
    input.totalVotes * 4 +
    input.actionCount * 10 +
    input.rotiCount * 12 +
    (input.stage - 1) * 6 +
    input.powerUpDamage;

  const multiplied = Math.round(rawDamage * (input.streakMultiplier >= 1.5 ? 1.15 : 1));
  const preFinaleCap = input.stage < 6 ? maxHp - 5 : maxHp;
  const clampedDamage = Math.min(preFinaleCap, Math.max(0, multiplied));
  const hp = Math.max(0, maxHp - clampedDamage);

  return {
    hp,
    maxHp,
    defeated: hp === 0,
    damageDealt: clampedDamage,
  };
}

export function calculateStreakMultiplier(
  previousActions: Array<{ completed: boolean }>,
): {
  active: boolean;
  multiplier: number;
  completedCount: number;
  totalCount: number;
  reason: string;
} {
  const totalCount = previousActions.length;
  if (totalCount === 0) {
    return {
      active: false,
      multiplier: 1.0,
      completedCount: 0,
      totalCount: 0,
      reason: 'Sem sprint anterior vinculada',
    };
  }

  const completedCount = previousActions.filter((a) => a.completed).length;
  const ratio = completedCount / totalCount;
  if (ratio >= 0.75) {
    return {
      active: true,
      multiplier: 2.0,
      completedCount,
      totalCount,
      reason: `Streak 2.0x ativo (${completedCount}/${totalCount} ações da sprint anterior concluídas)`,
    };
  }
  if (ratio >= 0.5) {
    return {
      active: true,
      multiplier: 1.5,
      completedCount,
      totalCount,
      reason: `Combo 1.5x ativo (${completedCount}/${totalCount} ações da sprint anterior concluídas)`,
    };
  }

  return {
    active: false,
    multiplier: 1.0,
    completedCount,
    totalCount,
    reason: `Combo não ativado (${completedCount}/${totalCount} ações concluídas na sprint anterior)`,
  };
}

export function redactBoardForUser(
  cards: CardRecord[],
  stage: StageNumber,
  currentUserEmail: string,
): CardRecord[] {
  if (stage !== 2) {
    return cards;
  }

  return cards.map((card) => {
    if (card.authorEmail === currentUserEmail) {
      return card;
    }
    return {
      ...card,
      content: '',
      authorEmail: 'hidden',
      authorName: 'Participante',
      redacted: true,
    };
  });
}

export function sortCardsByPriority(
  cards: CardRecord[],
  totals?: Map<string, number>,
): CardRecord[] {
  const totalOf = (card: CardRecord) => totals?.get(card.id) ?? card.voteCount;
  return [...cards].sort((a, b) => {
    const aVotes = totalOf(a);
    const bVotes = totalOf(b);
    if (bVotes !== aVotes) {
      return bVotes - aVotes;
    }
    return a.position - b.position;
  });
}

/**
 * Resolves the effective vote total of every card.
 *
 * Votes are persisted against the target they were cast on: a group holds its
 * own votes (`target_type = 'cluster'`) and its member cards keep none. Reading
 * `card.voteCount` therefore reports zero for every grouped card. This helper
 * maps the server-computed targets into two lookups so every consumer reports
 * the group total for grouped cards and the card total for ungrouped ones.
 *
 * `cardTotals` is keyed by card id and includes both grouped and ungrouped
 * cards, so callers can sort or render any card without branching. `clusterTotals`
 * exposes the group totals directly.
 */
export function resolveVoteTotals(params: {
  cards: CardRecord[];
  voteTargets: VoteTargetRecord[];
}): { cardTotals: Map<string, number>; clusterTotals: Map<string, number> } {
  const cardTotals = new Map<string, number>();
  const clusterTotals = new Map<string, number>();

  for (const target of params.voteTargets) {
    if (target.type === 'cluster') {
      clusterTotals.set(target.id, target.voteCount);
    } else {
      cardTotals.set(target.id, target.voteCount);
    }
  }

  // Grouped cards inherit their group's total; ungrouped cards keep their own.
  for (const card of params.cards) {
    if (card.clusterId) {
      cardTotals.set(card.id, clusterTotals.get(card.clusterId) ?? 0);
    } else if (!cardTotals.has(card.id)) {
      cardTotals.set(card.id, card.voteCount);
    }
  }

  return { cardTotals, clusterTotals };
}

/**
 * A group topic that qualified for the action agenda, paired with its member
 * cards and the vote total cast on the group itself.
 */
export interface ActionTopicCluster {
  cluster: ClusterRecord;
  members: CardRecord[];
  voteTotal: number;
}

export interface ActionTopicSelection {
  clusters: ActionTopicCluster[];
  cards: CardRecord[];
  hasVotedTopics: boolean;
}

/**
 * Selects the topics eligible for the action-plan agenda.
 *
 * A topic qualifies when it received at least one vote. Group totals come from
 * the vote targets (votes are stored against the group, never against its
 * member cards), so a group whose cards all read `voteCount === 0` can still
 * qualify. Cards inside a group are represented by the group and never listed
 * individually. Both lists stay ordered by vote total, descending.
 */
export function selectActionTopics(params: {
  cards: CardRecord[];
  clusters: ClusterRecord[];
  voteTargets: VoteTargetRecord[];
}): ActionTopicSelection {
  const { cards, clusters, voteTargets } = params;

  const clusterVotes = new Map<string, number>();
  const cardVotes = new Map<string, number>();
  for (const target of voteTargets) {
    if (target.type === 'cluster') {
      clusterVotes.set(target.id, target.voteCount);
    } else {
      cardVotes.set(target.id, target.voteCount);
    }
  }

  const cardsByCluster = new Map<string, CardRecord[]>();
  for (const card of cards) {
    if (!card.clusterId) continue;
    const list = cardsByCluster.get(card.clusterId) ?? [];
    list.push(card);
    cardsByCluster.set(card.clusterId, list);
  }

  const qualifiedClusters: ActionTopicCluster[] = [];
  for (const cluster of clusters) {
    const members = cardsByCluster.get(cluster.id) ?? [];
    if (members.length === 0) continue;
    const voteTotal = clusterVotes.get(cluster.id) ?? 0;
    if (voteTotal < 1) continue;
    qualifiedClusters.push({ cluster, members, voteTotal });
  }
  qualifiedClusters.sort((a, b) => {
    if (b.voteTotal !== a.voteTotal) return b.voteTotal - a.voteTotal;
    return a.cluster.position - b.cluster.position;
  });

  const qualifiedCards = cards
    .filter((card) => !card.clusterId && (cardVotes.get(card.id) ?? 0) >= 1)
    .sort((a, b) => {
      const aVotes = cardVotes.get(a.id) ?? 0;
      const bVotes = cardVotes.get(b.id) ?? 0;
      if (bVotes !== aVotes) return bVotes - aVotes;
      return a.position - b.position;
    });

  return {
    clusters: qualifiedClusters,
    cards: qualifiedCards,
    hasVotedTopics: qualifiedClusters.length > 0 || qualifiedCards.length > 0,
  };
}

export function computeCooperativeBadges(params: {
  cards: CardRecord[];
  clusters: ClusterRecord[];
  kudos: KudosRecord[];
  actions: ActionItemRecord[];
  participants: ParticipantRecord[];
  voteTargets?: VoteTargetRecord[];
}): BadgeAward[] {
  const participantMap = new Map(params.participants.map((p) => [p.email, p]));
  const nameOf = (email: string | null) => {
    if (!email) return 'Equipe';
    return participantMap.get(email)?.name ?? email.split('@')[0];
  };

  // 1. Arquiteto de Ideias (tópico com mais votos: grupo ou card solto)
  const { cardTotals, clusterTotals } = resolveVoteTotals({
    cards: params.cards,
    voteTargets: params.voteTargets ?? [],
  });
  let topCard: CardRecord | undefined;
  let topCardVotes = 0;
  for (const cluster of params.clusters) {
    const members = params.cards.filter((c) => c.clusterId === cluster.id);
    if (members.length === 0) continue;
    const votes = clusterTotals.get(cluster.id) ?? 0;
    if (votes > topCardVotes) {
      topCardVotes = votes;
      topCard = [...members].sort((a, b) => a.position - b.position)[0];
    }
  }
  for (const card of params.cards) {
    if (card.clusterId) continue;
    const votes = cardTotals.get(card.id) ?? card.voteCount;
    if (votes > topCardVotes) {
      topCardVotes = votes;
      topCard = card;
    }
  }

  // 2. Clean Code (quem mais agrupou cards)
  const topOrganizer = [...params.participants].sort(
    (a, b) => b.clusterMovesCount - a.clusterMovesCount,
  )[0];

  // 3. Bombeiro Sênior (mais Kudos recebidos)
  const kudosCount = new Map<string, number>();
  for (const k of params.kudos) {
    kudosCount.set(k.toEmail, (kudosCount.get(k.toEmail) ?? 0) + 1);
  }
  let topKudosEmail: string | null = null;
  let topKudosVal = 0;
  for (const [email, count] of kudosCount.entries()) {
    if (count > topKudosVal) {
      topKudosVal = count;
      topKudosEmail = email;
    }
  }

  // 4. Tech Lead da Ação (quem assumiu mais tarefas)
  const actionCount = new Map<string, number>();
  for (const a of params.actions) {
    for (const email of a.assignees) {
      actionCount.set(email, (actionCount.get(email) ?? 0) + 1);
    }
  }
  let topActionEmail: string | null = null;
  let topActionVal = 0;
  for (const [email, count] of actionCount.entries()) {
    if (count > topActionVal) {
      topActionVal = count;
      topActionEmail = email;
    }
  }

  const topOrgMoves = topOrganizer?.clusterMovesCount ?? 0;

  return [
    {
      id: 'architect',
      title: 'Arquiteto de Ideias',
      emoji: '🧙‍♂️',
      description: 'Autor do card mais votado da retrospectiva',
      winnerEmail: topCard ? topCard.authorEmail : null,
      winnerName: topCard ? topCard.authorName : 'Aguardando votos',
      metricLabel: `${topCardVotes} ${topCardVotes === 1 ? 'voto' : 'votos'}`,
    },
    {
      id: 'clean_code',
      title: 'Clean Code',
      emoji: '🧹',
      description: 'Quem mais organizou e agrupou cards por afinidade',
      winnerEmail: topOrganizer && topOrgMoves > 0 ? topOrganizer.email : null,
      winnerName:
        topOrganizer && topOrgMoves > 0
          ? topOrganizer.name
          : 'Aguardando agrupamentos',
      metricLabel: `${topOrgMoves} ${topOrgMoves === 1 ? 'agrupamento' : 'agrupamentos'}`,
    },
    {
      id: 'firefighter',
      title: 'Bombeiro Sênior',
      emoji: '🚒',
      description: 'Maior recebedor de Kudos do time na sessão',
      winnerEmail: topKudosEmail,
      winnerName: topKudosEmail ? nameOf(topKudosEmail) : 'Aguardando Kudos',
      metricLabel: `${topKudosVal} ${topKudosVal === 1 ? 'kudo' : 'kudos'}`,
    },
    {
      id: 'tech_lead',
      title: 'Tech Lead da Ação',
      emoji: '🚀',
      description: 'Quem mais assumiu responsabilidade no plano de ação',
      winnerEmail: topActionEmail,
      winnerName: topActionEmail ? nameOf(topActionEmail) : 'Aguardando ações',
      metricLabel: `${topActionVal} ${topActionVal === 1 ? 'ação' : 'ações'}`,
    },
  ];
}

export function generateMarkdownReport(params: {
  room: RoomMetadata;
  participants: ParticipantRecord[];
  cards: CardRecord[];
  clusters: ClusterRecord[];
  actions: ActionItemRecord[];
  kudos: KudosRecord[];
  roti: RotiRecord[];
  badges: BadgeAward[];
  voteTargets?: VoteTargetRecord[];
}): string {
  const theme = RETRO_THEMES[params.room.theme];
  const avgRoti =
    params.roti.length > 0
      ? (params.roti.reduce((acc, r) => acc + r.score, 0) / params.roti.length).toFixed(1)
      : 'N/A';

  const lines: string[] = [
    `# Sprint Retrospective — ${params.room.name}`,
    ``,
    `- **Tema:** ${theme.emoji} ${theme.name}`,
    `- **Participantes (${params.participants.length}):** ${params.participants.map((p) => `@${p.email}`).join(', ')}`,
    `- **Streak / Combo:** ${params.room.streakMultiplier.toFixed(1)}x (${params.room.streakReason})`,
    `- **Boss da Sprint:** ${theme.bossName} (${params.room.bossDefeated ? 'Derrotado' : `${params.room.bossHp}/${params.room.bossMaxHp} HP`})`,
    `- **ROTI Médio:** ${avgRoti} / 5.0 (${params.roti.length} ${params.roti.length === 1 ? 'avaliação' : 'avaliações'})`,
    ``,
    `## Plano de Ação 🎯`,
    ``,
  ];

  if (params.actions.length === 0) {
    lines.push(`- [ ] Nenhuma ação registrada nesta sessão.`);
  } else {
    for (const action of params.actions) {
      const check = action.completed ? 'x' : ' ';
      const owners =
        action.assignees.length > 0
          ? action.assignees.map((email) => `@${email}`).join(', ')
          : '@time';
      const due = action.dueDate || 'Próxima Sprint';
      const topic = action.topicLabel ? `Tópico: ${action.topicLabel}` : 'Ação geral da sprint';
      lines.push(`- [${check}] ${action.title} (${owners} - Prazo: ${due})`);
      lines.push(`  - ${topic}`);
      if (action.acceptanceCriteria.trim()) {
        lines.push(`  - Critério de aceite: ${action.acceptanceCriteria.trim()}`);
      }
    }
  }

  lines.push('', `## Percepções Priorizadas`, '');

  const { cardTotals, clusterTotals } = resolveVoteTotals({
    cards: params.cards,
    voteTargets: params.voteTargets ?? [],
  });
  const clusterTitles = new Map(params.clusters.map((cl) => [cl.id, cl.title]));

  for (const col of theme.columns) {
    lines.push(`### ${col.emoji} ${col.title}`);

    const colCards = params.cards.filter((c) => c.columnId === col.id);

    // One entry per group, plus one per ungrouped card. A group is a single
    // topic: its votes live on the group, never on its member cards.
    type Topic =
      | { kind: 'cluster'; id: string; title: string; votes: number; members: CardRecord[] }
      | { kind: 'card'; id: string; title: string; votes: number; position: number };

    const topics: Topic[] = [];

    for (const cluster of params.clusters) {
      const members = colCards.filter((c) => c.clusterId === cluster.id);
      if (members.length === 0) continue;
      topics.push({
        kind: 'cluster',
        id: cluster.id,
        title: cluster.title,
        votes: clusterTotals.get(cluster.id) ?? 0,
        members: [...members].sort((a, b) => a.position - b.position),
      });
    }

    for (const card of colCards) {
      if (card.clusterId) continue;
      topics.push({
        kind: 'card',
        id: card.id,
        title: card.content,
        votes: cardTotals.get(card.id) ?? card.voteCount,
        position: card.position,
      });
    }

    topics.sort((a, b) => {
      if (b.votes !== a.votes) return b.votes - a.votes;
      const aPos = a.kind === 'card' ? a.position : (a.members[0]?.position ?? 0);
      const bPos = b.kind === 'card' ? b.position : (b.members[0]?.position ?? 0);
      return aPos - bPos;
    });

    if (topics.length === 0) {
      lines.push(`- _Sem itens nesta coluna_`);
    } else {
      for (const topic of topics) {
        const label = topic.votes === 1 ? 'voto' : 'votos';
        if (topic.kind === 'card') {
          lines.push(`- (${topic.votes} ${label}) ${topic.title}`);
        } else {
          lines.push(`- (${topic.votes} ${label}) [${topic.title}]`);
          for (const member of topic.members) {
            lines.push(`  - ${member.content}`);
          }
        }
      }
    }
    lines.push('');
  }

  lines.push(`## Badges Cooperativas`, '');
  for (const badge of params.badges) {
    lines.push(`- ${badge.emoji} **${badge.title}:** ${badge.winnerName} (${badge.metricLabel})`);
  }

  if (params.kudos.length > 0) {
    lines.push('', `## Mural de Kudos`, '');
    for (const k of params.kudos) {
      lines.push(`- **${k.fromName} -> ${k.toName}** [${k.badge}]: "${k.message}"`);
    }
  }

  return lines.join('\n');
}

/**
 * Resolves the display definition of a stage for a given theme.
 *
 * Number, order and duration always come from the global STAGES array; a theme
 * may only override the labels. This keeps the ceremony flow identical across
 * themes while allowing thematic vocabulary.
 */
export function getThemeStageDefinition(
  themeId: ThemeId,
  stageNumber: StageNumber,
): StageDefinition {
  const base = STAGES.find((s) => s.number === stageNumber) ?? STAGES[0];
  const override = RETRO_THEMES[themeId].stageOverrides?.[stageNumber];
  if (!override) return base;
  return {
    ...base,
    shortTitle: override.shortTitle,
    title: override.title ?? override.shortTitle,
  };
}

/**
 * Computes the metrics of a theme's exclusive mechanic.
 *
 * Derived exclusively from board content (cards, actions, kudos), never from
 * time. This keeps the mechanic fully independent from the alert/pacing engine.
 */
export function computeThemeHookMetrics(params: {
  themeId: ThemeId;
  cards: CardRecord[];
  actions: ActionItemRecord[];
  kudos: KudosRecord[];
}): ThemeHookMetrics {
  if (params.themeId === 'cidade_livre') {
    const blockerCount = params.cards.filter(
      (c) => c.columnId === 'crashes_escapes',
    ).length;
    const completedActionsCount = params.actions.filter((a) => a.completed).length;
    const totalActionsCount = params.actions.length;
    // Closed concrete actions cool the heat down directly; still-open planned
    // actions cool half a step each.
    const cooling =
      completedActionsCount +
      Math.floor((totalActionsCount - completedActionsCount) * 0.5);
    const wantedStars = Math.min(5, Math.max(0, blockerCount - cooling));

    let verdict = 'Saímos limpos!';
    let tone: 'clean' | 'warning' | 'danger' = 'clean';
    if (wantedStars >= 5) {
      verdict = 'A cidade inteira atrás da gente!';
      tone = 'danger';
    } else if (wantedStars >= 2) {
      verdict = 'Esfriando os motores — feche ações para limpar as estrelas';
      tone = 'warning';
    }

    return {
      kind: 'cidade_livre',
      wantedStars,
      maxStars: 5,
      blockerCount,
      completedActionsCount,
      totalActionsCount,
      verdict,
      tone,
    };
  }

  if (params.themeId === 'reino_cogumelo') {
    const baseLives = 3;
    const lostLives = params.cards.filter(
      (c) => c.columnId === 'koopa_shell',
    ).length;
    const oneUps = params.kudos.length;
    const coinsCount = params.cards.filter(
      (c) => c.columnId === 'coins_collected',
    ).length;
    const remainingLives = Math.max(0, baseLives - lostLives + oneUps);

    let verdict = 'Fase sob controle — siga coletando moedas!';
    let tone: 'clean' | 'warning' | 'danger' = 'clean';
    if (remainingLives === 0) {
      verdict = 'Zero vidas! Envie Kudos para ganhar Cogumelos 1-Up';
      tone = 'danger';
    } else if (remainingLives === 1) {
      verdict = 'Última vida — hora de reforçar o time com 1-Ups';
      tone = 'warning';
    } else if (oneUps > 0) {
      verdict = `Combo alegre com +${oneUps} Cogumelo${oneUps === 1 ? '' : 's'} 1-Up via Kudos!`;
    }

    return {
      kind: 'reino_cogumelo',
      baseLives,
      lostLives,
      oneUps,
      remainingLives,
      coinsCount,
      verdict,
      tone,
    };
  }

  return null;
}

/**
 * Fase 5: snapshots distribuídos carregam uma revisão monotônica por sala.
 * Aplica somente revisões mais novas que a última aplicada; payloads sem
 * revisão (snapshot HTTP inicial ou servidor antigo) sempre aplicam.
 */
export function shouldApplySnapshotRevision(
  lastRevision: number | null | undefined,
  incomingRevision: number | null | undefined,
): boolean {
  if (incomingRevision === null || incomingRevision === undefined) return true;
  if (lastRevision === null || lastRevision === undefined) return true;
  return incomingRevision > lastRevision;
}

/**
 * Fase 5: funde um evento leve de presença no snapshot local, tocando apenas
 * o participante correspondente. Retorna a mesma referência quando nada muda.
 */
export function applyPresenceToSnapshot<T extends { participants: { email: string; status: ParticipantStatus }[] }>(
  snapshot: T,
  email: string,
  status: ParticipantStatus,
): T {
  let changed = false;
  const participants = snapshot.participants.map((participant) => {
    if (participant.email !== email || participant.status === status) return participant;
    changed = true;
    return { ...participant, status };
  });
  return changed ? { ...snapshot, participants } : snapshot;
}
