import { useEffect, useState } from 'react';
import { ArrowRight, Lock, Moon, ShieldCheck, Sun } from 'lucide-react';
import { AVATAR_OPTIONS } from '../shared/retroThemes';
import type { AvatarId, UserProfile } from '../shared/retroTypes';
import { AvatarIcon } from './AvatarIcon';

interface AuthConfigResponse {
  devMockAuth: boolean;
  googleEnabled: boolean;
  allowedDomain: string;
}

interface AuthScreenProps {
  darkMode: boolean;
  onToggleTheme: () => void;
  onAuthenticated: (token: string, user: UserProfile) => void;
}

function getPrimaryDomain(allowedDomain: string): string {
  return (allowedDomain.split(',')[0] || 'suaempresa.com.br').trim() || 'suaempresa.com.br';
}

function buildDemoPersonas(domain: string): Array<{ label: string; email: string; name: string; avatar: AvatarId }> {
  return [
    { label: 'Tech Lead', email: `techlead@${domain}`, name: 'Clara Mendes', avatar: 'rocket' },
    { label: 'Backend Dev', email: `dev@${domain}`, name: 'Lucas Andrade', avatar: 'terminal' },
    { label: 'QA / SRE', email: `qa@${domain}`, name: 'Marina Costa', avatar: 'shield' },
  ];
}

async function safeParseJson<T>(res: Response): Promise<T | null> {
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

export function AuthScreen({ darkMode, onToggleTheme, onAuthenticated }: AuthScreenProps) {
  const [config, setConfig] = useState<AuthConfigResponse>({
    devMockAuth: true,
    googleEnabled: false,
    allowedDomain: 'suaempresa.com.br',
  });
  const [email, setEmail] = useState('techlead@suaempresa.com.br');
  const [name, setName] = useState('Clara Mendes');
  const [avatar, setAvatar] = useState<AvatarId>('rocket');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [backendUnreachable, setBackendUnreachable] = useState(false);

  const primaryDomain = getPrimaryDomain(config.allowedDomain);
  const demoPersonas = buildDemoPersonas(primaryDomain);

  useEffect(() => {
    let active = true;
    void fetch('/api/auth/config')
      .then(async (r) => {
        const data = await safeParseJson<AuthConfigResponse>(r);
        if (!active) return;
        if (!r.ok || !data) {
          setBackendUnreachable(true);
          return;
        }
        setBackendUnreachable(false);
        setConfig(data);
        const nextDomain = getPrimaryDomain(data.allowedDomain);
        setEmail((prev) => {
          if (
            prev === 'techlead@suaempresa.com.br' ||
            prev === 'dev@suaempresa.com.br' ||
            prev === 'qa@suaempresa.com.br'
          ) {
            const prefix = prev.split('@')[0];
            return `${prefix}@${nextDomain}`;
          }
          return prev;
        });
      })
      .catch(() => {
        if (active) setBackendUnreachable(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleMockLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/mock-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, name, avatar }),
      });
      const data = await safeParseJson<{ token?: string; user?: UserProfile; error?: string }>(res);
      if (!res.ok || !data?.token || !data?.user) {
        if (!data) {
          setError(
            config.devMockAuth
              ? `Servidor de autenticação indisponível (HTTP ${res.status}). Verifique se o back-end foi iniciado com "npm run dev" ou "npm start".`
              : 'Não foi possível entrar agora. Tente novamente em instantes.',
          );
          return;
        }
        setError(data.error || 'Não foi possível entrar. Verifique seus dados e tente novamente.');
        return;
      }
      onAuthenticated(data.token, data.user);
    } catch {
      setError(
        config.devMockAuth
          ? 'Erro de conexão com o servidor de autenticação. Certifique-se de rodar "npm run dev" (ou "npm start" em produção) na porta configurada.'
          : 'Sem conexão com o serviço de acesso. Verifique sua internet e tente novamente.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleOAuth = async () => {
    setError(null);
    try {
      const redirectUri = `${window.location.origin}/auth/callback`;
      const res = await fetch(`/api/auth/google/url?redirectUri=${encodeURIComponent(redirectUri)}`);
      const data = await safeParseJson<{ url?: string; state?: string; error?: string }>(res);
      if (!res.ok || !data?.url || !data.state) {
        setError(
          config.devMockAuth
            ? data?.error || `Google OAuth não configurado (HTTP ${res.status}).`
            : 'Não foi possível iniciar o acesso com Google. Tente novamente.',
        );
        return;
      }
      window.sessionStorage.setItem('google_oauth_state', data.state);
      window.location.assign(data.url);
    } catch {
      setError('Não foi possível iniciar o acesso com Google. Tente novamente.');
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-zinc-50 dark:bg-[#09090B]">
      <header className="w-full border-b border-zinc-200 dark:border-white/[0.08] bg-white/80 dark:bg-[#09090B]/80 backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <div className="flex items-center gap-3 whitespace-nowrap shrink-0">
            <span className="h-7 w-7 rounded-lg bg-emerald-600 text-white inline-flex items-center justify-center font-mono text-xs font-bold">
              RL
            </span>
            <span className="text-base font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
              RetroLabs
            </span>
          </div>

          <div className="flex items-center gap-4 text-xs text-zinc-500 dark:text-zinc-400">
            <span className="hidden sm:inline font-mono">@{config.allowedDomain}</span>
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={darkMode ? 'Ativar modo claro' : 'Ativar modo escuro'}
              className="h-9 w-9 inline-flex items-center justify-center rounded-lg border border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
            >
              {darkMode ? <Sun size={16} /> : <Moon size={16} />}
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <section className="lg:col-span-6 space-y-5">
            <div className="text-xs font-mono text-emerald-600 dark:text-emerald-400 flex items-center gap-2">
              <ShieldCheck size={14} />
              <span>Acesso seguro com sua conta corporativa</span>
            </div>

            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50 leading-tight text-balance">
              Retrospectivas que terminam com um plano de ação.
            </h1>

            <p className="text-sm sm:text-base text-zinc-600 dark:text-zinc-400 leading-relaxed max-w-lg">
              Seis etapas guiadas em 60 minutos: cada pessoa escreve suas percepções em silêncio,
              o time agrupa as ideias parecidas, todos votam nas prioridades e a sessão termina
              com ações concretas e responsáveis definidos.
            </p>

            <div className="pt-2 border-t border-zinc-200 dark:border-white/[0.08] flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-zinc-500 dark:text-zinc-400 font-mono">
              <span>6 etapas guiadas</span>
              <span aria-hidden="true">·</span>
              <span>6 estilos visuais</span>
              <span aria-hidden="true">·</span>
              <span>relatório pronto para compartilhar</span>
            </div>
          </section>

          <section className="lg:col-span-6 bg-white dark:bg-zinc-900/90 border border-zinc-200 dark:border-white/[0.08] rounded-xl p-6 sm:p-8 shadow-sm">
            <div className="mb-6">
              <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                Entrar
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                Use seu e-mail corporativo <span className="font-mono text-zinc-700 dark:text-zinc-300">@{config.allowedDomain}</span> para acessar.
              </p>
            </div>

            {backendUnreachable && config.devMockAuth && (
              <div
                role="alert"
                className="mb-4 p-3 rounded-lg border border-amber-500/30 bg-amber-500/10 text-xs text-amber-700 dark:text-amber-300"
              >
                Não foi possível alcançar a API de autenticação (<span className="font-mono">/api/auth/config</span>). Se estiver rodando localmente, inicie o servidor completo com <span className="font-mono font-semibold">npm run dev</span> (ou <span className="font-mono font-semibold">npm start</span> após o build).
              </div>
            )}

            {backendUnreachable && !config.devMockAuth && (
              <div
                role="alert"
                className="mb-4 p-3 rounded-lg border border-amber-500/30 bg-amber-500/10 text-xs text-amber-700 dark:text-amber-300"
              >
                Não foi possível conectar ao serviço de acesso. Verifique sua conexão e tente novamente.
              </div>
            )}

            {!config.devMockAuth && !config.googleEnabled && !backendUnreachable && (
              <div
                role="alert"
                className="mb-4 p-3 rounded-lg border border-rose-500/30 bg-rose-500/10 text-xs text-rose-600 dark:text-rose-300"
              >
                O acesso não está disponível no momento. Procure o responsável pela plataforma na sua organização.
              </div>
            )}

            {config.googleEnabled && (
              <div className="mb-5">
                <button
                  type="button"
                  onClick={handleGoogleOAuth}
                  className="w-full py-2.5 px-4 rounded-lg border border-zinc-200 dark:border-white/15 bg-zinc-50 dark:bg-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-700 text-sm font-medium text-zinc-900 dark:text-zinc-100 flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                >
                  <Lock size={15} />
                  <span>Entrar com Google Corporativo</span>
                </button>
                {config.devMockAuth && (
                  <div className="my-4 flex items-center gap-3 text-xs text-zinc-400">
                    <span className="h-px flex-1 bg-zinc-200 dark:bg-white/10" />
                    <span>ou explore com um perfil de demonstração</span>
                    <span className="h-px flex-1 bg-zinc-200 dark:bg-white/10" />
                  </div>
                )}
              </div>
            )}

            {config.devMockAuth && (
              <form onSubmit={handleMockLogin} className="space-y-4">
                <div>
                  <span className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-2">
                    Perfis de demonstração
                  </span>
                  <div className="grid grid-cols-3 gap-2">
                    {demoPersonas.map((persona) => {
                      const active = email === persona.email;
                      return (
                        <button
                          key={persona.email}
                          type="button"
                          onClick={() => {
                            setEmail(persona.email);
                            setName(persona.name);
                            setAvatar(persona.avatar);
                            setError(null);
                          }}
                          className={`py-2 px-2.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap truncate ${active
                            ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                            : 'border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                            }`}
                        >
                          {persona.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="corp-email"
                    className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5"
                  >
                    E-mail corporativo
                  </label>
                  <input
                    id="corp-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={`voce@${primaryDomain}`}
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div>
                  <label
                    htmlFor="display-name"
                    className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5"
                  >
                    Como quer ser chamado
                  </label>
                  <input
                    id="display-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Seu nome na sala"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div>
                  <span className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-2">
                    Escolha seu avatar
                  </span>
                  <div className="grid grid-cols-4 gap-2">
                    {AVATAR_OPTIONS.map((opt) => {
                      const selected = avatar === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setAvatar(opt.id)}
                          aria-label={`Selecionar avatar ${opt.label}`}
                          aria-pressed={selected}
                          className={`p-2 rounded-lg border flex flex-col items-center gap-1.5 transition-colors ${selected
                            ? 'border-emerald-500 bg-emerald-500/10'
                            : 'border-zinc-200 dark:border-white/10 hover:bg-zinc-50 dark:hover:bg-zinc-800/60'
                            }`}
                        >
                          <AvatarIcon avatar={opt.id} size="sm" />
                          <span className="text-[11px] text-zinc-600 dark:text-zinc-400 truncate max-w-full">
                            {opt.label.split(' ')[0]}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {error && (
                  <div
                    role="alert"
                    className="p-3 rounded-lg border border-rose-500/30 bg-rose-500/10 text-xs text-rose-600 dark:text-rose-300"
                  >
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                >
                  <span>{submitting ? 'Entrando...' : 'Entrar'}</span>
                  <ArrowRight size={16} />
                </button>
              </form>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
