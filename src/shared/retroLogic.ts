import type {
  ActionItemRecord,
  BadgeAward,
  CardRecord,
  ClusterRecord,
  KudosRecord,
  ParticipantRecord,
  RoomMetadata,
  RotiRecord,
  StageNumber,
} from './retroTypes.ts';
import { RETRO_THEMES } from './retroThemes.ts';

export interface EmailValidationResult {
  valid: boolean;
  normalizedEmail: string;
  domain: string;
  error?: string;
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

export function sortCardsByPriority(cards: CardRecord[]): CardRecord[] {
  return [...cards].sort((a, b) => {
    if (b.voteCount !== a.voteCount) {
      return b.voteCount - a.voteCount;
    }
    return a.position - b.position;
  });
}

export function computeCooperativeBadges(params: {
  cards: CardRecord[];
  clusters: ClusterRecord[];
  kudos: KudosRecord[];
  actions: ActionItemRecord[];
  participants: ParticipantRecord[];
}): BadgeAward[] {
  const participantMap = new Map(params.participants.map((p) => [p.email, p]));
  const nameOf = (email: string | null) => {
    if (!email) return 'Equipe';
    return participantMap.get(email)?.name ?? email.split('@')[0];
  };

  // 1. Arquiteto de Ideias (card com mais votos)
  const sortedCards = sortCardsByPriority(params.cards);
  const topCard = sortedCards[0];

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

  const topCardVotes = topCard?.voteCount ?? 0;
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
    `## Plano de Ação`,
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
      lines.push(`- [${check}] ${action.title} (${owners} - Prazo: ${due})`);
      if (action.acceptanceCriteria.trim()) {
        lines.push(`  - Critério de aceite: ${action.acceptanceCriteria.trim()}`);
      }
    }
  }

  lines.push('', `## Percepções Priorizadas`, '');
  for (const col of theme.columns) {
    lines.push(`### ${col.emoji} ${col.title}`);
    const colCards = sortCardsByPriority(params.cards.filter((c) => c.columnId === col.id));
    if (colCards.length === 0) {
      lines.push(`- _Sem itens nesta coluna_`);
    } else {
      const clusterMap = new Map(params.clusters.map((cl) => [cl.id, cl.title]));
      for (const c of colCards) {
        const clusterPrefix = c.clusterId && clusterMap.has(c.clusterId)
          ? `[${clusterMap.get(c.clusterId)}] `
          : '';
        lines.push(`- (${c.voteCount} ${c.voteCount === 1 ? 'voto' : 'votos'}) ${clusterPrefix}${c.content}`);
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
