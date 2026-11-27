export type ThemeId = 'deploy' | 'rpg' | 'f1' | 'classic';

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
  previousRoomId: string | null;
  streakMultiplier: number;
  maxVotesPerUser: number;
  bossHp: number;
  bossMaxHp: number;
  bossDefeated: boolean;
  participantCount: number;
  actionCount: number;
  completedActionCount: number;
  createdAt: string;
}

export interface RoomMetadata {
  id: string;
  name: string;
  theme: ThemeId;
  stage: StageNumber;
  facilitatorEmail: string;
  previousRoomId: string | null;
  streakMultiplier: number;
  streakReason: string;
  maxVotesPerUser: number;
  prepMinutes: number;
  executionMinutes: number;
  timerRemainingSec: number;
  timerRunning: boolean;
  timerUpdatedAt: number;
  topicTimerTitle: string | null;
  topicTimerRemainingSec: number;
  topicTimerRunning: boolean;
  topicTimerUpdatedAt: number;
  activeTopicCardId: string | null;
  bossHp: number;
  bossMaxHp: number;
  bossDefeated: boolean;
  xpEarned: number;
  createdAt: string;
}

export interface ParticipantRecord {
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
}
