import { useState } from 'react';
import { Shield, Skull, Trophy } from 'lucide-react';
import { RETRO_THEMES } from '../shared/retroThemes';
import type { ActionItemRecord, CardRecord, RoomMetadata, RotiRecord, ThemeId } from '../shared/retroTypes';

interface ThemeArtworkProps {
  themeId: ThemeId;
  className?: string;
  imgClassName?: string;
  overlayClassName?: string;
  children?: React.ReactNode;
}

export function ThemeArtwork({
  themeId,
  className = '',
  imgClassName = 'w-full h-full object-cover',
  overlayClassName = 'bg-gradient-to-r from-zinc-950/90 via-zinc-950/70 to-zinc-950/35',
  children,
}: ThemeArtworkProps) {
  const theme = RETRO_THEMES[themeId];
  const [failed, setFailed] = useState(false);

  return (
    <div className={`relative overflow-hidden bg-zinc-950 ${className}`}>
      {!failed ? (
        <img
          src={theme.bannerImage}
          alt={theme.bannerAlt}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className={imgClassName}
        />
      ) : (
        <div
          className="w-full h-full flex items-center justify-center"
          style={{
            background: `radial-gradient(circle at 30% 30%, ${theme.barHex}33, transparent 60%), radial-gradient(circle at 80% 70%, ${theme.secondaryHex}28, transparent 55%), #09090b`,
          }}
        >
          <span className="text-3xl" aria-hidden="true">
            {theme.emoji}
          </span>
        </div>
      )}
      {overlayClassName && <div className={`absolute inset-0 ${overlayClassName}`} />}
      {children}
    </div>
  );
}

interface BossHpGaugeSvgProps {
  themeId: ThemeId;
  bossHp: number;
  bossMaxHp: number;
  bossDefeated: boolean;
  size?: number;
}

export function BossHpGaugeSvg({
  themeId,
  bossHp,
  bossMaxHp,
  bossDefeated,
  size = 84,
}: BossHpGaugeSvgProps) {
  const theme = RETRO_THEMES[themeId];
  const max = Math.max(1, bossMaxHp);
  const pct = bossDefeated ? 100 : Math.round(((max - bossHp) / max) * 100);
  const hpPct = bossDefeated ? 0 : Math.round((bossHp / max) * 100);
  const r = 34;
  const circumference = 2 * Math.PI * r;
  const strokeOffset = circumference - (pct / 100) * circumference;

  return (
    <div className="relative inline-flex items-center justify-center shrink-0" style={{ width: size, height: size }}>
      <svg viewBox="0 0 84 84" className="w-full h-full -rotate-90" aria-hidden="true">
        <circle
          cx="42"
          cy="42"
          r={r}
          fill="none"
          stroke="rgba(255,255,255,0.14)"
          strokeWidth="6"
        />
        <circle
          cx="42"
          cy="42"
          r={r}
          fill="none"
          stroke={bossDefeated ? '#10b981' : theme.barHex}
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={strokeOffset}
          className="transition-all duration-500"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-white">
        {bossDefeated ? (
          <Trophy size={16} className="text-emerald-400" />
        ) : (
          <Skull size={15} style={{ color: theme.secondaryHex }} />
        )}
        <span className="font-mono text-[11px] font-bold tabular-nums mt-0.5">
          {bossDefeated ? '100%' : `${hpPct}%`}
        </span>
      </div>
    </div>
  );
}

interface ColumnDistributionChartProps {
  themeId: ThemeId;
  cards: CardRecord[];
  showVotes?: boolean;
}

export function ColumnDistributionChart({
  themeId,
  cards,
  showVotes = false,
}: ColumnDistributionChartProps) {
  const theme = RETRO_THEMES[themeId];
  const totalCards = cards.length;
  const counts = theme.columns.map((col) => {
    const colCards = cards.filter((c) => c.columnId === col.id);
    const votes = colCards.reduce((sum, c) => sum + c.voteCount, 0);
    return {
      col,
      count: colCards.length,
      votes,
    };
  });
  const maxVal = Math.max(1, ...counts.map((c) => (showVotes ? Math.max(c.count, c.votes) : c.count)));

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between text-xs">
        <span className="font-semibold text-zinc-900 dark:text-zinc-100">
          Distribuição por Coluna ({theme.name})
        </span>
        <span className="font-mono text-zinc-500 dark:text-zinc-400 tabular-nums">
          {totalCards} {totalCards === 1 ? 'card' : 'cards'}
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {counts.map(({ col, count, votes }) => {
          const metric = showVotes ? votes : count;
          const widthPct = totalCards === 0 && metric === 0 ? 0 : Math.max(6, Math.round((metric / maxVal) * 100));
          return (
            <div
              key={col.id}
              className="rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-zinc-50/80 dark:bg-zinc-950/60 p-3 space-y-2"
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-medium text-zinc-800 dark:text-zinc-200 truncate">
                  {col.emoji} {col.title}
                </span>
                <span className="font-mono font-bold tabular-nums text-zinc-900 dark:text-zinc-100 shrink-0">
                  {count}
                  {showVotes ? ` · ${votes}v` : ''}
                </span>
              </div>
              <svg viewBox="0 0 100 6" className="w-full h-1.5 overflow-visible" aria-hidden="true">
                <rect x="0" y="0" width="100" height="6" rx="3" className="fill-zinc-200 dark:fill-zinc-800" />
                {widthPct > 0 && (
                  <rect
                    x="0"
                    y="0"
                    width={widthPct}
                    height="6"
                    rx="3"
                    fill={col.barHex}
                    className="transition-all duration-300"
                  />
                )}
              </svg>
            </div>
          );
        })}
      </div>
    </div>
  );
}

interface MissionArenaBannerProps {
  room: RoomMetadata;
  cardsCount: number;
  clustersCount: number;
  actionsCount: number;
  kudosCount: number;
}

export function MissionArenaBanner({
  room,
  cardsCount,
  clustersCount,
  actionsCount,
  kudosCount,
}: MissionArenaBannerProps) {
  const theme = RETRO_THEMES[room.theme];

  return (
    <section
      aria-label={`Arena temática ${theme.name}`}
      className="rounded-xl border border-zinc-200 dark:border-white/[0.08] overflow-hidden bg-zinc-950"
    >
      <ThemeArtwork
        themeId={room.theme}
        className="w-full min-h-[148px] flex items-center"
        imgClassName="absolute inset-0 w-full h-full object-cover object-center"
        overlayClassName="bg-gradient-to-r from-zinc-950/92 via-zinc-950/78 to-zinc-950/45"
      >
        <div className="relative z-10 w-full px-6 py-5 flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div className="space-y-1.5 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-zinc-300">
              <span>{theme.emoji} {theme.name}</span>
              <span aria-hidden="true">·</span>
              <span>{theme.tagline}</span>
            </div>
            <h2 className="text-lg sm:text-xl font-bold text-white tracking-tight text-balance">
              Boss da Missão: {theme.bossName}
            </h2>
            <p className="text-xs sm:text-sm text-zinc-300">
              {theme.bossSubtitle} — cada card, agrupamento, voto e ação causa dano até a vitória do time.
            </p>
            <div className="pt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono text-zinc-300 tabular-nums">
              <span>{cardsCount} cards</span>
              <span aria-hidden="true">·</span>
              <span>{clustersCount} grupos</span>
              <span aria-hidden="true">·</span>
              <span>{actionsCount} ações</span>
              <span aria-hidden="true">·</span>
              <span>{kudosCount} kudos</span>
            </div>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            <BossHpGaugeSvg
              themeId={room.theme}
              bossHp={room.bossHp}
              bossMaxHp={room.bossMaxHp}
              bossDefeated={room.bossDefeated}
              size={84}
            />
            <div className="text-white space-y-0.5">
              <div className="text-[11px] font-mono text-zinc-300 inline-flex items-center gap-1">
                <Shield size={12} style={{ color: theme.barHex }} />
                <span>Status do Boss</span>
              </div>
              <div className="font-mono text-sm font-bold tabular-nums">
                {room.bossDefeated ? 'Derrotado!' : `${room.bossHp} / ${room.bossMaxHp} HP`}
              </div>
              <div className="text-[11px] font-mono text-zinc-300 tabular-nums">
                +{room.xpEarned} XP acumulados
              </div>
            </div>
          </div>
        </div>
      </ThemeArtwork>
    </section>
  );
}

interface SummaryAnalyticsProps {
  themeId: ThemeId;
  cards: CardRecord[];
  actions: ActionItemRecord[];
  roti: RotiRecord[];
}

export function SummaryAnalytics({ themeId, cards, actions, roti }: SummaryAnalyticsProps) {
  const theme = RETRO_THEMES[themeId];
  const completedActions = actions.filter((a) => a.completed).length;
  const actionPct = actions.length > 0 ? Math.round((completedActions / actions.length) * 100) : 0;

  const rotiBuckets = [5, 4, 3, 2, 1].map((score) => ({
    score,
    count: roti.filter((r) => r.score === score).length,
  }));
  const maxBucket = Math.max(1, ...rotiBuckets.map((b) => b.count));

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <section className="lg:col-span-7 rounded-xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-zinc-900/90 p-6 space-y-4">
        <ColumnDistributionChart themeId={themeId} cards={cards} showVotes={true} />
      </section>

      <section className="lg:col-span-5 rounded-xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-zinc-900/90 p-6 space-y-4">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-zinc-900 dark:text-zinc-100">
            Pulso ROTI &amp; Execução do Plano
          </span>
          <span className="font-mono text-zinc-500 dark:text-zinc-400 tabular-nums">
            {completedActions}/{actions.length} ações ({actionPct}%)
          </span>
        </div>

        <div className="space-y-2">
          {rotiBuckets.map((b) => {
            const w = b.count === 0 ? 0 : Math.max(8, Math.round((b.count / maxBucket) * 100));
            return (
              <div key={b.score} className="flex items-center gap-3 text-xs">
                <span className="font-mono w-10 text-zinc-600 dark:text-zinc-400 tabular-nums shrink-0">
                  {b.score} ★
                </span>
                <svg viewBox="0 0 100 8" className="flex-1 h-2" aria-hidden="true">
                  <rect x="0" y="0" width="100" height="8" rx="4" className="fill-zinc-100 dark:fill-zinc-800" />
                  {w > 0 && (
                    <rect
                      x="0"
                      y="0"
                      width={w}
                      height="8"
                      rx="4"
                      fill={b.score >= 4 ? theme.barHex : theme.secondaryHex}
                      className="transition-all duration-300"
                    />
                  )}
                </svg>
                <span className="font-mono w-6 text-right text-zinc-700 dark:text-zinc-300 tabular-nums shrink-0">
                  {b.count}
                </span>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
