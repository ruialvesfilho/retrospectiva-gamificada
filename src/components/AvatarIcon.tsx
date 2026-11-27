import {
  Bug,
  Cpu,
  Gamepad2,
  GitBranch,
  Rocket,
  Shield,
  Terminal,
  Zap,
} from 'lucide-react';
import type { AvatarId } from '../shared/retroTypes';

const AVATAR_STYLES: Record<AvatarId, { bg: string; fg: string }> = {
  terminal: { bg: 'bg-emerald-500/15', fg: 'text-emerald-500 dark:text-emerald-400' },
  cpu: { bg: 'bg-cyan-500/15', fg: 'text-cyan-500 dark:text-cyan-400' },
  rocket: { bg: 'bg-sky-500/15', fg: 'text-sky-500 dark:text-sky-400' },
  shield: { bg: 'bg-violet-500/15', fg: 'text-violet-500 dark:text-violet-400' },
  zap: { bg: 'bg-amber-500/15', fg: 'text-amber-500 dark:text-amber-400' },
  bug: { bg: 'bg-rose-500/15', fg: 'text-rose-500 dark:text-rose-400' },
  gamepad: { bg: 'bg-indigo-500/15', fg: 'text-indigo-500 dark:text-indigo-400' },
  'git-branch': { bg: 'bg-orange-500/15', fg: 'text-orange-500 dark:text-orange-400' },
};

export function AvatarIcon({
  avatar,
  size = 'md',
  className = '',
}: {
  avatar: AvatarId;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const style = AVATAR_STYLES[avatar] ?? AVATAR_STYLES.terminal;
  const dims =
    size === 'xs'
      ? 'h-5 w-5'
      : size === 'sm'
        ? 'h-7 w-7'
        : size === 'lg'
          ? 'h-11 w-11'
          : 'h-9 w-9';
  const iconSize =
    size === 'xs' ? 11 : size === 'sm' ? 14 : size === 'lg' ? 20 : 16;

  const Icon =
    avatar === 'cpu'
      ? Cpu
      : avatar === 'rocket'
        ? Rocket
        : avatar === 'shield'
          ? Shield
          : avatar === 'zap'
            ? Zap
            : avatar === 'bug'
              ? Bug
              : avatar === 'gamepad'
                ? Gamepad2
                : avatar === 'git-branch'
                  ? GitBranch
                  : Terminal;

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-lg border border-black/5 dark:border-white/10 ${style.bg} ${style.fg} ${dims} ${className}`}
      aria-hidden="true"
    >
      <Icon size={iconSize} />
    </span>
  );
}
