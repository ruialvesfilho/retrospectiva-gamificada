import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Flame,
  Moon,
  Music,
  Pause,
  Play,
  RotateCcw,
  Share2,
  Skull,
  Sun,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { SocketConnectionState } from '../hooks/useRetroSocket';
import { RETRO_THEMES } from '../shared/retroThemes';
import type { ParticipantRecord, RoomMetadata } from '../shared/retroTypes';
import { AvatarIcon } from './AvatarIcon';

interface HeaderBarProps {
  room: RoomMetadata;
  participants: ParticipantRecord[];
  isFacilitator: boolean;
  connectionState: SocketConnectionState;
  darkMode: boolean;
  muted: boolean;
  lofiPlaying: boolean;
  bossHitPulse: boolean;
  onToggleTheme: () => void;
  onToggleMute: () => void;
  onToggleLofi: () => void;
  onControlTimer: (action: 'start' | 'pause' | 'reset') => void;
  onShareRoomLink: (roomId: string) => void;
  onLeaveRoom: () => void;
}

function formatClock(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const min = Math.floor(safe / 60);
  const sec = safe % 60;
  return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

export function HeaderBar({
  room,
  participants,
  isFacilitator,
  connectionState,
  darkMode,
  muted,
  lofiPlaying,
  bossHitPulse,
  onToggleTheme,
  onToggleMute,
  onToggleLofi,
  onControlTimer,
  onShareRoomLink,
  onLeaveRoom,
}: HeaderBarProps) {
  const theme = RETRO_THEMES[room.theme];
  const [liveSec, setLiveSec] = useState(room.timerRemainingSec);
  const [copiedLink, setCopiedLink] = useState(false);

  useEffect(() => {
    setLiveSec(room.timerRemainingSec);
    if (!room.timerRunning) return;

    const id = window.setInterval(() => {
      setLiveSec((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [room.timerRemainingSec, room.timerRunning, room.timerUpdatedAt]);

  const connectedParticipants = participants.filter((p) => p.connected);
  const displayCount = connectedParticipants.length || participants.length;
  const hpPercent = Math.round((room.bossHp / Math.max(1, room.bossMaxHp)) * 100);

  return (
    <header className={`sm:sticky sm:top-0 z-30 border-b ${theme.headerBorder} bg-white/85 dark:bg-[#09090B]/85 backdrop-blur-md`}>
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-4">
        {/* Left: Back + Room title + Prep/Streak metadata */}
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onLeaveRoom}
            aria-label="Voltar para lista de salas"
            className="h-9 w-9 inline-flex items-center justify-center rounded-lg border border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 shrink-0"
          >
            <ArrowLeft size={16} />
          </button>

          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-base" aria-hidden="true">{theme.emoji}</span>
              <h1 className="text-sm sm:text-base font-bold text-zinc-900 dark:text-zinc-100 truncate max-w-[200px] sm:max-w-[340px]">
                {room.name}
              </h1>
              {room.streakMultiplier > 1 && (
                <span className="inline-flex items-center gap-1 text-xs font-mono font-semibold text-amber-600 dark:text-amber-400 whitespace-nowrap">
                  <Flame size={13} />
                  {room.streakMultiplier.toFixed(1)}x Combo
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-zinc-500 dark:text-zinc-400 font-mono">
              <span className={theme.accentText}>{theme.name}</span>
              <span aria-hidden="true">·</span>
              <span>Preparo: {room.prepMinutes} min</span>
              <span aria-hidden="true">·</span>
              <span>Execução: {room.executionMinutes} min</span>
              <span aria-hidden="true">·</span>
              <span>XP: {room.xpEarned}</span>
              <span aria-hidden="true">·</span>
              <span className={connectionState === 'connected' ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-500'}>
                {connectionState === 'connected' ? 'WS Sincronizado' : 'Reconectando...'}
              </span>
            </div>
          </div>
        </div>

        {/* Center: Execution Timer + Sprint Boss HP */}
        <div className="flex flex-wrap items-center gap-4 sm:gap-6">
          {/* Countdown */}
          <div className="flex items-center gap-2.5 px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-900">
            <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
              Timer
            </span>
            <span
              data-testid="execution-timer"
              className={`font-mono text-sm font-bold tabular-nums ${
                liveSec < 300 ? 'text-rose-500' : 'text-zinc-900 dark:text-zinc-100'
              }`}
            >
              {formatClock(liveSec)}
            </span>

            {isFacilitator && (
              <div className="flex items-center gap-1 pl-1 border-l border-zinc-200 dark:border-white/10">
                <button
                  type="button"
                  onClick={() => onControlTimer(room.timerRunning ? 'pause' : 'start')}
                  aria-label={room.timerRunning ? 'Pausar cronômetro' : 'Iniciar cronômetro'}
                  className="p-1 rounded hover:bg-zinc-200 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-200"
                >
                  {room.timerRunning ? <Pause size={13} /> : <Play size={13} />}
                </button>
                <button
                  type="button"
                  onClick={() => onControlTimer('reset')}
                  aria-label="Resetar cronômetro de 60 minutos"
                  className="p-1 rounded hover:bg-zinc-200 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-200"
                >
                  <RotateCcw size={13} />
                </button>
              </div>
            )}
          </div>

          {/* Boss HP Bar */}
          <div
            className={`min-w-[210px] sm:min-w-[240px] ${bossHitPulse ? 'animate-boss-hit' : ''}`}
            data-testid="boss-hp-bar"
          >
            <div className="flex items-center justify-between gap-3 text-xs mb-1">
              <span className="font-semibold text-zinc-800 dark:text-zinc-200 inline-flex items-center gap-1.5 truncate">
                <Skull size={13} className={room.bossDefeated ? 'text-emerald-500' : theme.accentText} />
                <span className="truncate">{theme.bossName}</span>
              </span>
              <span className="font-mono text-[11px] tabular-nums text-zinc-500 dark:text-zinc-400 whitespace-nowrap shrink-0">
                {room.bossDefeated ? 'Derrotado!' : `${room.bossHp}/${room.bossMaxHp} HP`}
              </span>
            </div>
            <div className="h-2 w-full rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 bg-gradient-to-r ${
                  room.bossDefeated ? 'from-emerald-500 to-teal-400' : theme.progressFill
                }`}
                style={{ width: `${room.bossDefeated ? 100 : hpPercent}%` }}
              />
            </div>
          </div>
        </div>

        {/* Right: Connected Participants + Audio & Theme toggles */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 pr-2 border-r border-zinc-200 dark:border-white/10">
            <div className="flex -space-x-1.5">
              {participants.slice(0, 5).map((p) => (
                <div
                  key={p.email}
                  title={`${p.name} (${p.connected ? (p.status === 'typing' ? 'escrevendo...' : p.status === 'ready' ? 'pronto' : 'online') : 'offline'})`}
                  className={`relative transition-opacity ${p.connected ? 'opacity-100' : 'opacity-40'}`}
                >
                  <AvatarIcon avatar={p.avatar} size="sm" />
                </div>
              ))}
            </div>
            <span
              data-testid="participant-count"
              className="text-xs font-mono text-zinc-700 dark:text-zinc-300 inline-flex items-center gap-1 whitespace-nowrap"
            >
              <Users size={13} />
              Participantes: {displayCount} {displayCount === 1 ? 'pessoa' : 'pessoas'}
            </span>
          </div>

          <button
            type="button"
            onClick={() => {
              onShareRoomLink(room.id);
              setCopiedLink(true);
              window.setTimeout(() => setCopiedLink(false), 2000);
            }}
            aria-label="Copiar link de convite da sala"
            className="h-8 px-2.5 rounded-lg border border-zinc-200 dark:border-white/10 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            {copiedLink ? <Check size={13} className="text-emerald-500" /> : <Share2 size={13} />}
            <span className="hidden md:inline">{copiedLink ? 'Copiado' : 'Convidar'}</span>
          </button>

          <button
            type="button"
            onClick={onToggleLofi}
            aria-label={lofiPlaying ? 'Pausar música Lo-Fi' : 'Tocar música Lo-Fi para escrita'}
            aria-pressed={lofiPlaying}
            className={`h-8 px-2.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              lofiPlaying
                ? `${theme.accentBorder} ${theme.accentSoftBg} ${theme.accentText}`
                : 'border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'
            }`}
          >
            <Music size={13} />
            <span className="hidden md:inline">Lo-Fi</span>
          </button>

          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Ativar efeitos sonoros 8-bit' : 'Silenciar áudio'}
            className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            {muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={darkMode ? 'Ativar modo claro' : 'Ativar modo escuro'}
            className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            {darkMode ? <Sun size={15} /> : <Moon size={15} />}
          </button>
        </div>
      </div>
    </header>
  );
}
