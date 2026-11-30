import { useMemo, useState } from 'react';
import { Check, Copy, Download, FileJson, FileText, Lock, Power, Star, Trophy } from 'lucide-react';
import { generateMarkdownReport } from '../shared/retroLogic';
import { RETRO_THEMES } from '../shared/retroThemes';
import type { RoomSnapshot, UserProfile } from '../shared/retroTypes';
import { BossHpGaugeSvg, SummaryAnalytics, ThemeArtwork } from './ThemeVisuals';

interface SummaryStageProps {
  snapshot: RoomSnapshot;
  currentUser: UserProfile;
  isFacilitator: boolean;
  onSubmitRoti: (score: number, comment: string) => void;
  onCloseRoom: () => void;
}

export function SummaryStage({
  snapshot,
  currentUser,
  isFacilitator,
  onSubmitRoti,
  onCloseRoom,
}: SummaryStageProps) {
  const { room, participants, cards, clusters, actions, kudos, roti, badges, voteTargets } = snapshot;
  const theme = RETRO_THEMES[room.theme];
  const isClosed = Boolean(room.closedAt);
  const [confirmingClose, setConfirmingClose] = useState(false);

  const myRoti = roti.find((r) => r.participantEmail === currentUser.email);
  const [score, setScore] = useState<number>(myRoti?.score ?? 5);
  const [comment, setComment] = useState<string>(myRoti?.comment ?? '');
  const [copied, setCopied] = useState(false);

  const avgRoti =
    roti.length > 0
      ? (roti.reduce((sum, r) => sum + r.score, 0) / roti.length).toFixed(1)
      : '—';

  const markdown = useMemo(
    () =>
      generateMarkdownReport({
        room,
        participants,
        cards,
        clusters,
        actions,
        kudos,
        roti,
        badges,
        voteTargets,
      }),
    [room, participants, cards, clusters, actions, kudos, roti, badges, voteTargets],
  );

  const handleCopyMarkdown = async () => {
    try {
      await navigator.clipboard.writeText(markdown);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      // ignore clipboard errors in restricted contexts
    }
  };

  const handleDownload = (format: 'md' | 'json') => {
    const content = format === 'md' ? markdown : JSON.stringify(snapshot, null, 2);
    const mime = format === 'md' ? 'text/markdown;charset=utf-8' : 'application/json;charset=utf-8';
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${room.id}-retro.${format}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {isClosed && (
        <div
          data-testid="closed-room-banner"
          className="rounded-xl border border-zinc-300 dark:border-white/15 bg-zinc-100 dark:bg-zinc-900/80 px-5 py-3.5 flex items-center gap-2.5 text-sm text-zinc-700 dark:text-zinc-200"
        >
          <Lock size={16} className="text-zinc-500" />
          <span>Esta retrospectiva está encerrada. Visualização somente leitura.</span>
        </div>
      )}

      {/* Thematic Victory Banner */}
      <section className={`rounded-xl border ${theme.accentBorder} overflow-hidden bg-zinc-950`}>
        <ThemeArtwork
          themeId={room.theme}
          className="w-full min-h-[156px] flex items-center"
          imgClassName="absolute inset-0 w-full h-full object-cover object-center"
          overlayClassName="bg-gradient-to-r from-zinc-950/92 via-zinc-950/80 to-zinc-950/50"
        >
          <div className="relative z-10 w-full p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
            <div className="flex items-center gap-4">
              <BossHpGaugeSvg
                themeId={room.theme}
                bossHp={room.bossHp}
                bossMaxHp={room.bossMaxHp}
                bossDefeated={room.bossDefeated}
                size={80}
              />
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-white font-bold text-lg">
                  <Trophy size={20} style={{ color: theme.barHex }} />
                  <span>
                    {room.bossDefeated
                      ? `${theme.bossName} Derrotado!`
                      : `Missão em Encerramento — ${theme.bossName}`}
                  </span>
                </div>
                <p className="text-xs text-zinc-300">
                  {theme.emoji} {theme.name} · Envie seu voto de ROTI para consolidar +{room.xpEarned} XP para a equipe.
                </p>
              </div>
            </div>

            <div className="flex flex-col items-end gap-2">
              <div className="flex items-center gap-6 font-mono text-white">
                <div>
                  <div className="text-[11px] text-zinc-300">ROTI Médio</div>
                  <div className="text-xl font-bold tabular-nums">
                    {avgRoti} / 5.0
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-zinc-300">XP da Missão</div>
                  <div className="text-xl font-bold tabular-nums" style={{ color: theme.barHex }}>
                    +{room.xpEarned}
                  </div>
                </div>
              </div>

              {isFacilitator && !isClosed && (
                confirmingClose ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmingClose(false);
                        onCloseRoom();
                      }}
                      data-testid="confirm-close-room"
                      className="py-1.5 px-3 rounded-lg text-xs font-semibold bg-rose-600 hover:bg-rose-500 text-white whitespace-nowrap"
                    >
                      Confirmar encerramento
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmingClose(false)}
                      className="py-1.5 px-3 rounded-lg text-xs font-medium border border-white/20 text-zinc-200 hover:bg-white/10 whitespace-nowrap"
                    >
                      Cancelar
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmingClose(true)}
                    data-testid="close-room-button"
                    className="py-1.5 px-3 rounded-lg text-xs font-semibold border border-rose-400/50 text-rose-200 hover:bg-rose-500/15 inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Power size={13} />
                    Encerrar Retrospectiva
                  </button>
                )
              )}
            </div>
          </div>
        </ThemeArtwork>
      </section>

      {/* Theme-Colored SVG Analytics */}
      <SummaryAnalytics themeId={room.theme} cards={cards} actions={actions} roti={roti} kudos={kudos} voteTargets={voteTargets} />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* ROTI + Badges */}
        <div className="lg:col-span-6 space-y-6">
          <section className="rounded-xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-zinc-900/90 p-6 space-y-4">
            <div>
              <h2 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
                Avaliação ROTI (Retorno sobre o Tempo Investido)
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                De 1 a 5, quanto esta retrospectiva valeu o tempo investido?
              </p>
            </div>

            <div className="flex items-center gap-2">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  disabled={isClosed}
                  onClick={() => setScore(n)}
                  aria-label={`Nota ROTI ${n}`}
                  aria-pressed={score === n}
                  className={`flex-1 py-2.5 rounded-lg border font-mono text-sm font-bold inline-flex items-center justify-center gap-1 transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${score === n
                    ? 'border-amber-500 bg-amber-500/15 text-amber-600 dark:text-amber-300'
                    : 'border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800'
                    }`}
                >
                  <Star size={14} className={score >= n ? 'fill-amber-400 text-amber-400' : ''} />
                  <span>{n}</span>
                </button>
              ))}
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={comment}
                disabled={isClosed}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Feedback breve sobre o formato (opcional)"
                aria-label="Comentário ROTI"
                className="flex-1 px-3 py-2 text-xs rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 disabled:opacity-50"
              />
              <button
                type="button"
                disabled={isClosed}
                onClick={() => onSubmitRoti(score, comment)}
                className={`py-2 px-4 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${theme.accentBg}`}
              >
                {isClosed ? 'Encerrada' : myRoti ? 'Atualizar ROTI' : 'Enviar ROTI'}
              </button>
            </div>
          </section>

          {/* Cooperative Badges Podium */}
          <section className="rounded-xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-zinc-900/90 p-6 space-y-4">
            <h2 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
              Badges Cooperativas da Sprint
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {badges.map((b) => (
                <div
                  key={b.id}
                  className="rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-950/70 p-4 space-y-1.5"
                >
                  <div className="text-sm font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                    <span>{b.emoji}</span>
                    <span>{b.title}</span>
                  </div>
                  <div className={`text-xs font-semibold ${theme.accentText}`}>
                    {b.winnerName} · <span className="font-mono">{b.metricLabel}</span>
                  </div>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">{b.description}</p>
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* Dev-Ready Export */}
        <section className="lg:col-span-6 rounded-xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-zinc-900/90 p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
                Exportação Dev-Ready
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Formato pronto para colar no GitHub Issues, Notion ou Jira.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleCopyMarkdown}
                className={`py-2 px-3.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${theme.accentBg}`}
              >
                {copied ? <Check size={14} /> : <Copy size={14} />}
                <span>{copied ? 'Copiado!' : 'Copiar Markdown'}</span>
              </button>
              <button
                type="button"
                onClick={() => handleDownload('md')}
                className="py-2 px-3 rounded-lg border border-zinc-200 dark:border-white/10 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <FileText size={14} />
                <span>.MD</span>
              </button>
              <button
                type="button"
                onClick={() => handleDownload('json')}
                className="py-2 px-3 rounded-lg border border-zinc-200 dark:border-white/10 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <FileJson size={14} />
                <span>.JSON</span>
              </button>
            </div>
          </div>

          <pre
            data-testid="markdown-preview"
            className="p-4 rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-950 font-mono text-xs text-zinc-800 dark:text-zinc-200 overflow-x-auto max-h-[420px] whitespace-pre-wrap leading-relaxed"
          >
            {markdown}
          </pre>

          <div className="flex items-center gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
            <Download size={12} />
            <span>Dados persistidos localmente em SQLite 3 (data/retrospective.db).</span>
          </div>
        </section>
      </div>
    </div>
  );
}
