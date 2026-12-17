export type ThemeId =
  | 'deploy'
  | 'rpg'
  | 'f1'
  | 'classic'
  | 'cidade_livre'
  | 'reino_cogumelo';

export type StageNumber = 1 | 2 | 3 | 4 | 5 | 6;

export type ParticipantStatus = 'idle' | 'typing' | 'ready';

export type AvatarId =
  | 'terminal'
  | 'cpu'
  | 'rocket'
  | 'shield'
  | 'zap'
  | 'bug'
  | 'gamepad'
  | 'git-branch';

export interface UserProfile {
  email: string;
  name: string;
  avatar: AvatarId;
  domain: string;
}

export interface RoomSummary {
  id: string;
  name: string;
  theme: ThemeId;
  stage: StageNumber;
  facilitatorEmail: string;
  facilitatorName: string;
  facilitatorUserId: string | null;
  previousRoomId: string | null;
  streakMultiplier: number;
  maxVotesPerUser: number;
  bossHp: number;
  bossMaxHp: number;
  bossDefeated: boolean;
  participantCount: number;
  actionCount: number;
  completedActionCount: number;
  closedAt: string | null;
  createdAt: string;
}

export type AlertLevel = 'none' | 'warning' | 'urgency' | 'finished';

export type AlertTimerKind = 'room' | 'topic';

/** Payload of the `timer:alert` WebSocket event emitted by the server. */
export interface TimerAlertPayload {
  roomId: string;
  timer: AlertTimerKind;
  level: AlertLevel;
  remainingSec: number;
}

/** Payload of the `stage:budget-alert` event emitted when a stage overruns. */
export interface StageBudgetAlertPayload {
  roomId: string;
  stage: StageNumber;
  overBySec: number;
  budgetSec: number;
}

export interface AlertThresholds {
  /** Remaining seconds at which each level fires, descending. */
  warningSec: number;
  urgencySec: number;
  /** Always fires at zero; kept explicit for serialization clarity. */
  finishedSec: 0;
}

export interface AlertConfig {
  soundEnabled: boolean;
  stageBudgetAlertsEnabled: boolean;
  thresholds: AlertThresholds;
}

export type SessionPacing = 'ahead' | 'on_pace' | 'at_risk' | 'behind';

export interface PacingResult {
  pacing: SessionPacing;
  /** Positive = seconds ahead of budget, negative = seconds behind. */
  deltaSec: number;
  /** True when the current stage exceeded its own duration budget. */
  stageOverBudget: boolean;
  stageOverBySec: number;
}

export interface RoomMetadata {
  id: string;
  name: string;
  theme: ThemeId;
  stage: StageNumber;
  facilitatorEmail: string;
  facilitatorUserId: string | null;
  organizationId: string | null;
  squadId: string | null;
  previousRoomId: string | null;
  streakMultiplier: number;
  streakReason: string;
  maxVotesPerUser: number;
  prepMinutes: number;
  executionMinutes: number;
  timerRemainingSec: number;
  timerRunning: boolean;
  timerUpdatedAt: number;
  /** Epoch ms when the current stage began; drives stage-budget pacing. */
  stageStartedAt: number | null;
  topicTimerTitle: string | null;
  topicTimerRemainingSec: number;
  topicTimerRunning: boolean;
  topicTimerUpdatedAt: number;
  activeTopicCardId: string | null;
  activeTopicClusterId: string | null;
  bossHp: number;
  bossMaxHp: number;
  bossDefeated: boolean;
  xpEarned: number;
  alertConfig: AlertConfig;
  timerAlertLevel: AlertLevel;
  topicAlertLevel: AlertLevel;
  closedAt: string | null;
  createdAt: string;
}

export interface ParticipantRecord {
  userId?: string | null;
  email: string;
  name: string;
  avatar: AvatarId;
  connected: boolean;
  status: ParticipantStatus;
  battery: number;
  commitMessage: string;
  clusterMovesCount: number;
  joinedAt: string;
}

export interface KudosRecord {
  id: string;
  roomId: string;
  fromEmail: string;
  fromName: string;
  toEmail: string;
  toName: string;
  badge: string;
  message: string;
  createdAt: string;
}

export interface ClusterRecord {
  id: string;
  roomId: string;
  columnId: string;
  title: string;
  position: number;
  createdBy: string;
  createdAt: string;
}

export interface CardRecord {
  id: string;
  roomId: string;
  columnId: string;
  clusterId: string | null;
  content: string;
  authorUserId?: string | null;
  authorEmail: string;
  authorName: string;
  authorAvatar: AvatarId;
  position: number;
  voteCount: number;
  userVoted: boolean;
  redacted?: boolean;
  createdAt: string;
}

export interface ActionItemRecord {
  id: string;
  roomId: string;
  linkedCardId: string | null;
  linkedClusterId: string | null;
  topicLabel: string | null;
  title: string;
  acceptanceCriteria: string;
  dueDate: string;
  assignees: string[];
  completed: boolean;
  createdBy: string;
  createdAt: string;
}

export interface RotiRecord {
  roomId: string;
  participantEmail: string;
  score: number;
  comment: string;
  createdAt: string;
}

export interface BadgeAward {
  id: string;
  title: string;
  emoji: string;
  description: string;
  winnerEmail: string | null;
  winnerName: string;
  metricLabel: string;
}

export interface PowerUpEvent {
  id: string;
  name: string;
  triggeredBy: string;
  effect: string;
  timestamp: number;
}

export type VoteTargetType = 'card' | 'cluster';

export interface VoteTargetRecord {
  id: string;
  type: VoteTargetType;
  label: string;
  columnId: string;
  cardIds: string[];
  voteCount: number;
  userVoted: boolean;
}

export interface RoomSnapshot {
  room: RoomMetadata;
  participants: ParticipantRecord[];
  kudos: KudosRecord[];
  clusters: ClusterRecord[];
  cards: CardRecord[];
  actions: ActionItemRecord[];
  roti: RotiRecord[];
  badges: BadgeAward[];
  remainingVotes: number;
  powerUps: PowerUpEvent[];
  voteTargets: VoteTargetRecord[];
  /** Revisão monotônica da distribuição WebSocket (Fase 5); ausente no snapshot HTTP inicial. */
  revision?: number;
}

/**
 * Theme-exclusive mechanic metrics. Each variant is derived from board content
 * only, so it never interferes with the time-based alert/pacing engine.
 */
export interface CidadeLivreHookMetrics {
  kind: 'cidade_livre';
  wantedStars: number;
  maxStars: number;
  blockerCount: number;
  completedActionsCount: number;
  totalActionsCount: number;
  verdict: string;
  tone: 'clean' | 'warning' | 'danger';
}

export interface ReinoCogumeloHookMetrics {
  kind: 'reino_cogumelo';
  baseLives: number;
  lostLives: number;
  oneUps: number;
  remainingLives: number;
  coinsCount: number;
  verdict: string;
  tone: 'clean' | 'warning' | 'danger';
}

export type ThemeHookMetrics =
  | CidadeLivreHookMetrics
  | ReinoCogumeloHookMetrics
  | null;
