import { useState } from 'react';
import { Award, BatteryCharging, CheckCircle2, GitCommitHorizontal, Send } from 'lucide-react';
import { KUDOS_BADGES, RETRO_THEMES } from '../shared/retroThemes';
import type {
  ActionItemRecord,
  CardRecord,
  KudosRecord,
  ParticipantRecord,
  RoomMetadata,
  UserProfile,
} from '../shared/retroTypes';
import { AvatarIcon } from './AvatarIcon';
import { MissionArenaBanner } from './ThemeVisuals';

interface LobbyStageProps {
  room: RoomMetadata;
  cardsCount: number;
  clustersCount: number;
  actionsCount: number;
  cards?: CardRecord[];
  actions?: ActionItemRecord[];
  currentUser: UserProfile;
  participants: ParticipantRecord[];
  kudos: KudosRecord[];
  onSubmitCheckin: (battery: number, commitMessage: string) => void;
  onSendKudos: (toEmail: string, badge: string, message: string) => void;
}

export function LobbyStage({
  room,
  cardsCount,
  clustersCount,
  actionsCount,
  cards = [],
  actions = [],
  currentUser,
  participants,
  kudos,
  onSubmitCheckin,
  onSendKudos,
}: LobbyStageProps) {
  const theme = RETRO_THEMES[room.theme];
  const me = participants.find((p) => p.email === currentUser.email);
  const [battery, setBattery] = useState(me?.battery ?? 80);
  const [commitMessage, setCommitMessage] = useState(
    me?.commitMessage || 'feat: fechar sprint com testes verdes',
  );

  const otherParticipants = participants.filter((p) => p.email !== currentUser.email);
  const [kudoTarget, setKudoTarget] = useState(
    otherParticipants[0]?.email || currentUser.email,
  );
  const [kudoBadge, setKudoBadge] = useState<string>(KUDOS_BADGES[0]);
  const [kudoMsg, setKudoMsg] = useState('');

  const handleCheckin = (e: React.FormEvent) => {
    e.preventDefault();
    if (!commitMessage.trim()) return;
    onSubmitCheckin(battery, commitMessage.trim());
  };

  const handleKudos = (e: React.FormEvent) => {
    e.preventDefault();
    if (!kudoMsg.trim()) return;
    onSendKudos(kudoTarget || currentUser.email, kudoBadge, kudoMsg.trim());
    setKudoMsg('');
  };

  return (
    <div className="space-y-6">
      <MissionArenaBanner
        room={room}
        cardsCount={cardsCount}
        clustersCount={clustersCount}
        actionsCount={actionsCount}
        kudosCount={kudos.length}
        cards={cards}
        actions={actions}
        kudos={kudos}
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Personal Check-in + Team Grid */}
        <div className="lg:col-span-7 space-y-6">
          <section className="rounded-xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-zinc-900/90 p-6">
            <div className="flex items-center justify-between gap-4 mb-5">
              <div>
                <h2 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
                  Check-in &ldquo;Commit da Sprint&rdquo;
                </h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                  Compartilhe seu nível de energia e resuma sua sprint em uma linha de commit.
                </p>
              </div>
              {me?.status === 'ready' && (
                <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${theme.accentText}`}>
                  <CheckCircle2 size={14} />
                  Check-in registrado
                </span>
              )}
            </div>

            <form onSubmit={handleCheckin} className="space-y-4">
              <div>
                <div className="flex items-center justify-between text-xs mb-2">
                  <label htmlFor="battery-range" className="font-medium text-zinc-700 dark:text-zinc-300 inline-flex items-center gap-1.5">
                    <BatteryCharging size={14} className={theme.accentText} />
                    <span>Termômetro de Bateria</span>
                  </label>
                  <span className="font-mono font-bold tabular-nums text-zinc-900 dark:text-zinc-100">
                    {battery}%
                  </span>
                </div>
                <input
                  id="battery-range"
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={battery}
                  onChange={(e) => setBattery(Number(e.target.value))}
                  style={{ accentColor: theme.barHex }}
                  className="w-full cursor-pointer"
                />
                <div className="flex justify-between text-[11px] font-mono text-zinc-400 mt-1">
                  <span>0% Esgotado</span>
                  <span>50% Estável</span>
                  <span>100% Modo Turbo</span>
                </div>
              </div>

              <div>
                <label
                  htmlFor="commit-input"
                  className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5"
                >
                  Mensagem de Commit
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <div className="flex-1 flex items-center rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-950 px-3">
                    <span className="font-mono text-xs text-zinc-400 mr-2 shrink-0 select-none">
                      git commit -m &quot;
                    </span>
                    <input
                      id="commit-input"
                      type="text"
                      required
                      value={commitMessage}
                      onChange={(e) => setCommitMessage(e.target.value)}
                      placeholder="fix: resolvi o bug de cache"
                      className="w-full py-2 text-xs font-mono bg-transparent text-zinc-900 dark:text-zinc-100 focus:outline-none"
                    />
                    <span className="font-mono text-xs text-zinc-400 ml-1 shrink-0 select-none">
                      &quot;
                    </span>
                  </div>
                  <button
                    type="submit"
                    className={`py-2 px-4 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${theme.accentBg}`}
                  >
                    <GitCommitHorizontal size={14} />
                    <span>Salvar Check-in</span>
                  </button>
                </div>
              </div>
            </form>
          </section>

          {/* Team Check-in Feed */}
          <section className="rounded-xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-zinc-900/90 p-6">
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 mb-4">
              Commits do Time ({participants.length})
            </h3>
            <div className="divide-y divide-zinc-200 dark:divide-white/[0.06]">
              {participants.map((p) => (
                <div key={p.email} className="py-3 first:pt-0 last:pb-0 flex items-start justify-between gap-4">
                  <div className="flex items-start gap-3 min-w-0">
                    <AvatarIcon avatar={p.avatar} size="md" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-xs">
                        <span className="font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                          {p.name}
                        </span>
                        <span aria-hidden="true" className="text-zinc-400">·</span>
                        <span className="font-mono text-zinc-500 dark:text-zinc-400">
                          {p.connected ? 'online' : 'offline'}
                        </span>
                      </div>
                      <p className="mt-1 font-mono text-xs text-zinc-600 dark:text-zinc-300 break-words">
                        {p.commitMessage
                          ? `git commit -m "${p.commitMessage}"`
                          : 'Aguardando commit de check-in...'}
                      </p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="font-mono text-xs font-semibold tabular-nums text-zinc-700 dark:text-zinc-300">
                      {p.battery}%
                    </span>
                    <div className="w-14 h-1.5 rounded-full bg-zinc-200 dark:bg-zinc-800 mt-1 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${p.battery >= 70
                            ? 'bg-emerald-500'
                            : p.battery >= 40
                              ? 'bg-amber-500'
                              : 'bg-rose-500'
                          }`}
                        style={{ width: `${p.battery}%` }}
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* Right: Kudos Mural */}
        <section className="lg:col-span-5 rounded-xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-zinc-900/90 p-6 flex flex-col">
          <div className="mb-4">
            <h2 className="text-base font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
              <Award size={16} className="text-amber-500" />
              <span>Mural de Kudos — PR Aprovado com Louvor</span>
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Reconheça colegas em tempo real. Kudos somam para a badge Bombeiro Sênior.
            </p>
          </div>

          <form onSubmit={handleKudos} className="space-y-3 pb-5 border-b border-zinc-200 dark:border-white/[0.08]">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="kudo-target" className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                  Para quem
                </label>
                <select
                  id="kudo-target"
                  value={kudoTarget}
                  onChange={(e) => setKudoTarget(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100"
                >
                  {participants.map((p) => (
                    <option key={p.email} value={p.email}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="kudo-badge" className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                  Tipo de Kudos
                </label>
                <select
                  id="kudo-badge"
                  value={kudoBadge}
                  onChange={(e) => setKudoBadge(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100"
                >
                  {KUDOS_BADGES.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={kudoMsg}
                onChange={(e) => setKudoMsg(e.target.value)}
                placeholder="Valeu por revisar o PR crítico na sexta!"
                aria-label="Mensagem de agradecimento Kudos"
                className="flex-1 px-3 py-2 text-xs rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
              <button
                type="submit"
                className="py-2 px-3.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Send size={13} />
                <span>Enviar</span>
              </button>
            </div>
          </form>

          <div className="mt-4 space-y-3 flex-1 overflow-y-auto max-h-[380px]">
            {kudos.length === 0 ? (
              <div className="py-8 text-center text-xs text-zinc-500 dark:text-zinc-400">
                Nenhum Kudos enviado ainda nesta sala. Seja o primeiro a reconhecer um colega.
              </div>
            ) : (
              kudos.map((k) => (
                <div
                  key={k.id}
                  className="p-3.5 rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-zinc-50 dark:bg-zinc-950/70 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                      {k.fromName} → {k.toName}
                    </span>
                    <span className="font-mono text-[11px] text-amber-600 dark:text-amber-400">
                      {k.badge}
                    </span>
                  </div>
                  <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
                    &ldquo;{k.message}&rdquo;
                  </p>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
