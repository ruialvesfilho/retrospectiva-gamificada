import type { AvatarId, StageNumber, ThemeId } from './retroTypes.ts';

export interface ThemeColumn {
  id: string;
  title: string;
  subtitle: string;
  emoji: string;
  accentBorder: string;
  accentText: string;
  accentBg: string;
  barHex: string;
}

export interface ThemeConfig {
  id: ThemeId;
  name: string;
  tagline: string;
  emoji: string;
  bossName: string;
  bossSubtitle: string;
  bannerImage: string;
  bannerAlt: string;
  /** Optional display font utility applied to headings of this theme. */
  headingClass?: string;
  /** Short label of the theme's exclusive mechanic, shown in the theme picker. */
  hookTitle?: string;
  /** One-line explanation of the theme's exclusive mechanic. */
  hookDescription?: string;
  /** Per-stage label overrides. Number, order and duration stay global. */
  stageOverrides?: Partial<
    Record<StageNumber, { shortTitle: string; title?: string }>
  >;
  accentText: string;
  accentBg: string;
  accentSoftBg: string;
  accentBorder: string;
  accentRing: string;
  progressFill: string;
  canvasTint: string;
  headerBorder: string;
  barHex: string;
  secondaryHex: string;
  columns: ThemeColumn[];
}

export const RETRO_THEMES: Record<ThemeId, ThemeConfig> = {
  deploy: {
    id: 'deploy',
    name: 'Deploy & Produção',
    tagline: 'Pipeline CI/CD, estabilidade e débito técnico',
    emoji: '🚀',
    bossName: 'Monolito Instável v0.9',
    bossSubtitle: 'Incidentes em produção & pipelines quebradas',
    bannerImage: '/src/assets/images/theme_deploy_arena_1795736429012.jpg',
    bannerAlt: 'Sala de controle de deploy em nuvem com monolito central iluminado em esmeralda e ciano',
    accentText: 'text-emerald-600 dark:text-emerald-400',
    accentBg: 'bg-emerald-600 hover:bg-emerald-500 text-white',
    accentSoftBg: 'bg-emerald-500/10',
    accentBorder: 'border-emerald-500/40',
    accentRing: 'focus-visible:ring-emerald-500 focus:ring-emerald-500',
    progressFill: 'from-cyan-500 to-emerald-500',
    canvasTint: 'from-emerald-500/[0.06] via-cyan-500/[0.02] to-transparent',
    headerBorder: 'border-emerald-500/20',
    barHex: '#10b981',
    secondaryHex: '#06b6d4',
    columns: [
      {
        id: 'build_passing',
        title: 'Build Passing',
        subtitle: 'O que funcionou bem na sprint',
        emoji: '✅',
        accentBorder: 'border-emerald-500/30',
        accentText: 'text-emerald-600 dark:text-emerald-400',
        accentBg: 'bg-emerald-500/10',
        barHex: '#10b981',
      },
      {
        id: 'bugs_hotfixes',
        title: 'Bugs & Hotfixes',
        subtitle: 'O que deu erro ou travou entregas',
        emoji: '🐛',
        accentBorder: 'border-rose-500/30',
        accentText: 'text-rose-600 dark:text-rose-400',
        accentBg: 'bg-rose-500/10',
        barHex: '#f43f5e',
      },
      {
        id: 'tech_debt',
        title: 'Tech Debt',
        subtitle: 'Dívidas técnicas acumuladas',
        emoji: '⚠️',
        accentBorder: 'border-amber-500/30',
        accentText: 'text-amber-600 dark:text-amber-400',
        accentBg: 'bg-amber-500/10',
        barHex: '#f59e0b',
      },
      {
        id: 'refactoring',
        title: 'Refatoração',
        subtitle: 'Ideias de melhoria e automação',
        emoji: '⚡',
        accentBorder: 'border-cyan-500/30',
        accentText: 'text-cyan-600 dark:text-cyan-400',
        accentBg: 'bg-cyan-500/10',
        barHex: '#06b6d4',
      },
    ],
  },
  rpg: {
    id: 'rpg',
    name: 'RPG / Dungeon Crawler',
    tagline: 'Buffs, debuffs e loot da expedição ágil',
    emoji: '🎮',
    bossName: 'Dragão do Scope Creep',
    bossSubtitle: 'Requisitos obscuros e bloqueios da masmorra',
    bannerImage: '/src/assets/images/theme_rpg_dungeon_1795736429689.jpg',
    bannerAlt: 'Câmara de masmorra RPG com cristais arcanos violetas, poções e silhueta de dragão',
    accentText: 'text-violet-600 dark:text-violet-400',
    accentBg: 'bg-violet-600 hover:bg-violet-500 text-white',
    accentSoftBg: 'bg-violet-500/10',
    accentBorder: 'border-violet-500/40',
    accentRing: 'focus-visible:ring-violet-500 focus:ring-violet-500',
    progressFill: 'from-violet-500 to-amber-500',
    canvasTint: 'from-violet-500/[0.07] via-amber-500/[0.02] to-transparent',
    headerBorder: 'border-violet-500/20',
    barHex: '#8b5cf6',
    secondaryHex: '#f59e0b',
    columns: [
      {
        id: 'buffs',
        title: 'Buffs',
        subtitle: 'O que deu força e velocidade ao grupo',
        emoji: '🛡️',
        accentBorder: 'border-violet-500/30',
        accentText: 'text-violet-600 dark:text-violet-400',
        accentBg: 'bg-violet-500/10',
        barHex: '#8b5cf6',
      },
      {
        id: 'debuffs',
        title: 'Debuffs',
        subtitle: 'O que drenou energia ou causou atrito',
        emoji: '☠️',
        accentBorder: 'border-rose-500/30',
        accentText: 'text-rose-600 dark:text-rose-400',
        accentBg: 'bg-rose-500/10',
        barHex: '#f43f5e',
      },
      {
        id: 'potions_loot',
        title: 'Poções & Loot',
        subtitle: 'Aprendizados e descobertas valiosas',
        emoji: '🧪',
        accentBorder: 'border-amber-500/30',
        accentText: 'text-amber-600 dark:text-amber-400',
        accentBg: 'bg-amber-500/10',
        barHex: '#f59e0b',
      },
      {
        id: 'next_quest',
        title: 'Próxima Quest',
        subtitle: 'Experimentações para a próxima sprint',
        emoji: '⚔️',
        accentBorder: 'border-emerald-500/30',
        accentText: 'text-emerald-600 dark:text-emerald-400',
        accentBg: 'bg-emerald-500/10',
        barHex: '#10b981',
      },
    ],
  },
  f1: {
    id: 'f1',
    name: 'Pit-Stop F1',
    tagline: 'Telemetria, voltas rápidas e troca de pneus',
    emoji: '🏎️',
    bossName: 'Box Travado & Pneu Frio',
    bossSubtitle: 'Gargalos de review e filas de QA',
    bannerImage: '/src/assets/images/theme_f1_pitstop_1795736429272.jpg',
    bannerAlt: 'Garagem noturna de Pit-Stop de Fórmula 1 com carro de fibra de carbono sob luzes laranja',
    accentText: 'text-orange-600 dark:text-orange-400',
    accentBg: 'bg-orange-600 hover:bg-orange-500 text-white',
    accentSoftBg: 'bg-orange-500/10',
    accentBorder: 'border-orange-500/40',
    accentRing: 'focus-visible:ring-orange-500 focus:ring-orange-500',
    progressFill: 'from-red-500 to-orange-500',
    canvasTint: 'from-orange-500/[0.06] via-red-500/[0.02] to-transparent',
    headerBorder: 'border-orange-500/20',
    barHex: '#f97316',
    secondaryHex: '#ef4444',
    columns: [
      {
        id: 'fast_lap',
        title: 'Volta Rápida',
        subtitle: 'Aceleradores que deram ritmo ao time',
        emoji: '🏎️',
        accentBorder: 'border-emerald-500/30',
        accentText: 'text-emerald-600 dark:text-emerald-400',
        accentBg: 'bg-emerald-500/10',
        barHex: '#10b981',
      },
      {
        id: 'yellow_flag',
        title: 'Bandeira Amarela',
        subtitle: 'Gargalos, filas e interrupções',
        emoji: '🛑',
        accentBorder: 'border-red-500/30',
        accentText: 'text-red-600 dark:text-red-400',
        accentBg: 'bg-red-500/10',
        barHex: '#ef4444',
      },
      {
        id: 'telemetry',
        title: 'Ajuste de Telemetria',
        subtitle: 'Mudanças práticas para o próximo GP',
        emoji: '🔧',
        accentBorder: 'border-orange-500/30',
        accentText: 'text-orange-600 dark:text-orange-400',
        accentBg: 'bg-orange-500/10',
        barHex: '#f97316',
      },
    ],
  },
  classic: {
    id: 'classic',
    name: 'Clássico Ágil',
    tagline: 'Formato direto para alinhamento rápido',
    emoji: '📋',
    bossName: 'Sombra da Inércia',
    bossSubtitle: 'Ações antigas esquecidas no backlog',
    bannerImage: '/src/assets/images/theme_classic_agile_1795736430214.jpg',
    bannerAlt: 'Estúdio arquitetônico moderno com quadros geométricos azul-celeste e instrumentos de precisão',
    accentText: 'text-sky-600 dark:text-sky-400',
    accentBg: 'bg-sky-600 hover:bg-sky-500 text-white',
    accentSoftBg: 'bg-sky-500/10',
    accentBorder: 'border-sky-500/40',
    accentRing: 'focus-visible:ring-sky-500 focus:ring-sky-500',
    progressFill: 'from-sky-500 to-emerald-500',
    canvasTint: 'from-sky-500/[0.06] via-cyan-500/[0.02] to-transparent',
    headerBorder: 'border-sky-500/20',
    barHex: '#0ea5e9',
    secondaryHex: '#10b981',
    columns: [
      {
        id: 'went_well',
        title: 'O que foi bom',
        subtitle: 'Práticas que devemos manter',
        emoji: '🟢',
        accentBorder: 'border-emerald-500/30',
        accentText: 'text-emerald-600 dark:text-emerald-400',
        accentBg: 'bg-emerald-500/10',
        barHex: '#10b981',
      },
      {
        id: 'improve',
        title: 'O que pode melhorar',
        subtitle: 'Pontos de dor e fricção',
        emoji: '🟡',
        accentBorder: 'border-amber-500/30',
        accentText: 'text-amber-600 dark:text-amber-400',
        accentBg: 'bg-amber-500/10',
        barHex: '#f59e0b',
      },
      {
        id: 'expectations',
        title: 'Expectativa',
        subtitle: 'O que esperamos para a próxima sprint',
        emoji: '🔵',
        accentBorder: 'border-sky-500/30',
        accentText: 'text-sky-600 dark:text-sky-400',
        accentBg: 'bg-sky-500/10',
        barHex: '#0ea5e9',
      },
    ],
  },
  cidade_livre: {
    id: 'cidade_livre',
    name: 'Cidade Livre',
    tagline: 'Nível de Procura por dívida técnica & fuga limpa',
    emoji: '🚗',
    bossName: 'Chefe da Máfia do Escopo',
    bossSubtitle: 'Controla o centro da cidade e cobra pedágio em toda entrega',
    bannerImage: '/src/assets/images/theme_cidade_livre_1795895725134.jpg',
    bannerAlt:
      'Metrópole costeira ao entardecer em roxo-noite, neon amarelo e laranja com cupê esportivo no mirante',
    headingClass: 'font-condensed tracking-wide',
    hookTitle: 'Nível de Procura (1⭐ a 5⭐)',
    hookDescription:
      'Sobe a cada bloqueio em Batidas e Fugas e esfria quando ações concretas são fechadas.',
    stageOverrides: {
      1: {
        shortTitle: 'Esconderijo',
        title: 'Esconderijo — Check-in da Equipe',
      },
      2: {
        shortTitle: 'Reconhecimento',
        title: 'Reconhecimento — Escrita Silenciosa',
      },
      3: {
        shortTitle: 'Montagem do Grupo',
        title: 'Montagem do Grupo — Agrupamento',
      },
      4: {
        shortTitle: 'Escolha do Alvo',
        title: 'Escolha do Alvo — Votação Anônima',
      },
      5: { shortTitle: 'O Assalto', title: 'O Assalto — Plano de Ação' },
      6: { shortTitle: 'Fuga Limpa', title: 'Fuga Limpa — Resumo & Veredito' },
    },
    accentText: 'text-amber-600 dark:text-amber-400',
    accentBg: 'bg-amber-500 hover:bg-amber-400 text-zinc-950',
    accentSoftBg: 'bg-purple-500/15',
    accentBorder: 'border-amber-500/45',
    accentRing: 'focus-visible:ring-amber-400 focus:ring-amber-400',
    progressFill: 'from-purple-600 via-amber-400 to-orange-500',
    canvasTint: 'from-purple-900/[0.16] via-amber-500/[0.05] to-transparent',
    headerBorder: 'border-amber-500/25',
    barHex: '#f59e0b',
    secondaryHex: '#a855f7',
    columns: [
      {
        id: 'missions_done',
        title: 'Missões Concluídas',
        subtitle: 'Entregas que rodaram sem perseguição',
        emoji: '🏁',
        accentBorder: 'border-amber-400/35',
        accentText: 'text-amber-600 dark:text-amber-400',
        accentBg: 'bg-amber-500/10',
        barHex: '#f59e0b',
      },
      {
        id: 'crashes_escapes',
        title: 'Batidas e Fugas',
        subtitle: 'Bloqueios e dívidas que aumentam estrelas de procura',
        emoji: '🚨',
        accentBorder: 'border-orange-500/35',
        accentText: 'text-orange-600 dark:text-orange-400',
        accentBg: 'bg-orange-500/10',
        barHex: '#f97316',
      },
      {
        id: 'informants',
        title: 'Informantes',
        subtitle: 'Sinais precoces e aprendizados da rua',
        emoji: '🕶️',
        accentBorder: 'border-purple-500/35',
        accentText: 'text-purple-600 dark:text-purple-400',
        accentBg: 'bg-purple-500/10',
        barHex: '#a855f7',
      },
      {
        id: 'next_heist',
        title: 'Próximo Assalto',
        subtitle: 'Jogadas e melhorias para a próxima sprint',
        emoji: '💼',
        accentBorder: 'border-yellow-500/35',
        accentText: 'text-yellow-600 dark:text-yellow-300',
        accentBg: 'bg-yellow-500/10',
        barHex: '#eab308',
      },
    ],
  },
  reino_cogumelo: {
    id: 'reino_cogumelo',
    name: 'Reino Cogumelo',
    tagline: 'Tom leve, vidas do time e 1-Ups com Kudos',
    emoji: '🍄',
    bossName: 'Bowser do Retrabalho',
    bossSubtitle: 'Sequestra a sprint no castelo e solta Bob-ombs de escopo',
    bannerImage: '/src/assets/images/theme_reino_cogumelo_1795895725510.jpg',
    bannerAlt:
      'Reino ensolarado de céu azul com blocos de tijolo, moedas douradas, canos verdes e castelo ao fundo',
    hookTitle: 'Vidas & Cogumelos 1-Up',
    hookDescription:
      'Começa com 3 vidas; cada Casco de Tartaruga custa 1 vida e cada Kudo recebido gera +1-Up.',
    stageOverrides: {
      1: {
        shortTitle: 'Mundo 1-1',
        title: 'Mundo 1-1 — Check-in & Kudos 1-Up',
      },
      2: {
        shortTitle: 'Fase de Coleta',
        title: 'Fase de Coleta — Escrita Silenciosa',
      },
      3: { shortTitle: 'Blocos "?"', title: 'Blocos "?" — Agrupamento' },
      4: {
        shortTitle: 'Batalha contra o Chefe',
        title: 'Batalha contra o Chefe — Votação',
      },
      5: { shortTitle: 'Castelo', title: 'Castelo — Plano de Ação' },
      6: {
        shortTitle: 'Bandeira Final',
        title: 'Bandeira Final — Resumo da Fase',
      },
    },
    accentText: 'text-sky-600 dark:text-sky-400',
    accentBg: 'bg-sky-600 hover:bg-sky-500 text-white',
    accentSoftBg: 'bg-sky-500/15',
    accentBorder: 'border-sky-500/45',
    accentRing: 'focus-visible:ring-sky-500 focus:ring-sky-500',
    progressFill: 'from-sky-500 via-amber-400 to-red-500',
    canvasTint: 'from-sky-500/[0.11] via-amber-400/[0.04] to-transparent',
    headerBorder: 'border-sky-500/25',
    barHex: '#0284c7',
    secondaryHex: '#dc2626',
    columns: [
      {
        id: 'coins_collected',
        title: 'Moedas Coletadas',
        subtitle: 'O que gerou valor real para o time',
        emoji: '🪙',
        accentBorder: 'border-amber-400/40',
        accentText: 'text-amber-600 dark:text-amber-400',
        accentBg: 'bg-amber-400/12',
        barHex: '#eab308',
      },
      {
        id: 'koopa_shell',
        title: 'Casco de Tartaruga',
        subtitle: 'Impedimentos que nos acertaram de surpresa (-1 vida)',
        emoji: '🐢',
        accentBorder: 'border-red-500/40',
        accentText: 'text-red-600 dark:text-red-400',
        accentBg: 'bg-red-500/10',
        barHex: '#dc2626',
      },
      {
        id: 'one_up_shrooms',
        title: 'Cogumelos 1-Up',
        subtitle: 'Aprendizados que nos fizeram crescer',
        emoji: '🍄',
        accentBorder: 'border-emerald-500/35',
        accentText: 'text-emerald-600 dark:text-emerald-400',
        accentBg: 'bg-emerald-500/10',
        barHex: '#16a34a',
      },
      {
        id: 'warp_pipe',
        title: 'Cano para o Próximo Mundo',
        subtitle: 'Ação que nos leva ao próximo nível',
        emoji: '🟢',
        accentBorder: 'border-sky-500/40',
        accentText: 'text-sky-600 dark:text-sky-400',
        accentBg: 'bg-sky-500/12',
        barHex: '#0284c7',
      },
    ],
  },
};

export interface StageDefinition {
  number: StageNumber;
  shortTitle: string;
  title: string;
  durationMin: number;
  facilitationTip: string;
}

export const STAGES: StageDefinition[] = [
  {
    number: 1,
    shortTitle: 'Check-in',
    title: 'Lobby & Check-in "Commit da Sprint"',
    durationMin: 5,
    facilitationTip:
      'Peça para cada pessoa resumir a sprint em uma linha de git commit e enviar um Kudos rápido antes de abrir a escrita silenciosa.',
  },
  {
    number: 2,
    shortTitle: 'Escrita',
    title: 'Coleta de Percepções (Escrita Silenciosa)',
    durationMin: 10,
    facilitationTip:
      'Mantenha o foco individual: as percepções dos colegas ficam ocultas até a etapa de Leitura para evitar viés de ancoragem.',
  },
  {
    number: 3,
    shortTitle: 'Agrupar',
    title: 'Leitura e Agrupamento por Afinidade',
    durationMin: 10,
    facilitationTip:
      'Junte ideias parecidas arrastando uma sobre a outra para formar grupos temáticos e renomeie o grupo antes da votação.',
  },
  {
    number: 4,
    shortTitle: 'Votação',
    title: 'Votação Anônima por Prioridade',
    durationMin: 5,
    facilitationTip:
      'Use as teclas 1, 2 e 3 ou clique para distribuir votos. A autoria dos votos nunca é exposta; ao avançar, os tópicos ordenam pelo ranking.',
  },
  {
    number: 5,
    shortTitle: 'Ações',
    title: 'Discussão e Plano de Ação',
    durationMin: 25,
    facilitationTip:
      'Inicie o timer de 8 min para cada tópico mais votado e defina ações concretas com múltiplos responsáveis, prazo e critério de aceite.',
  },
  {
    number: 6,
    shortTitle: 'Resumo',
    title: 'Encerramento, Conquistas e Exportação',
    durationMin: 5,
    facilitationTip:
      'Colete o ROTI (1 a 5), celebre a derrota do Boss da Sprint e copie o relatório Markdown pronto para GitHub, Notion ou Jira.',
  },
];

export const AVATAR_OPTIONS: { id: AvatarId; label: string }[] = [
  { id: 'terminal', label: 'Terminal Root' },
  { id: 'cpu', label: 'Kernel Core' },
  { id: 'rocket', label: 'Deploy Lead' },
  { id: 'shield', label: 'SecOps Guard' },
  { id: 'zap', label: 'Perf Tuner' },
  { id: 'bug', label: 'Bug Hunter' },
  { id: 'gamepad', label: 'Quest Master' },
  { id: 'git-branch', label: 'Merge Ninja' },
];

export const KUDOS_BADGES = [
  'PR Aprovado com Louvor',
  'Salvou o Deploy',
  'Pair Programming Épico',
  'Unblock Instantâneo',
] as const;
