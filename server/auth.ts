import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { SignJWT, jwtVerify } from 'jose';
import { appConfig } from './config.ts';
import { normalizeEmailAddress } from './services/identityService.ts';
import type { AvatarId, UserProfile } from '../src/shared/retroTypes.ts';
import { AVATAR_OPTIONS } from '../src/shared/retroThemes.ts';

export interface AuthenticatedRequest extends Request {
  user?: UserProfile;
  userId?: string;
  organizationId?: string;
  organizationRole?: string;
}

export interface SessionUser extends UserProfile {
  userId?: string;
}

const VALID_AVATARS = new Set<string>(AVATAR_OPTIONS.map((a) => a.id));
const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;
const oauthStates = new Map<string, { redirectUri: string; expiresAt: number }>();

function pruneOAuthStates(now: number): void {
  for (const [state, record] of oauthStates) {
    if (record.expiresAt <= now) oauthStates.delete(state);
  }
}

export function expectedGoogleRedirectUri(): string {
  return new URL('/auth/callback', appConfig.appUrl).toString();
}

export function issueGoogleOAuthState(redirectUri: string): string {
  const expectedRedirectUri = expectedGoogleRedirectUri();
  if (redirectUri !== expectedRedirectUri) {
    throw new Error('Redirect URI OAuth não corresponde à URL configurada da aplicação.');
  }

  const now = Date.now();
  pruneOAuthStates(now);
  if (oauthStates.size >= 1000) {
    throw new Error('Muitas tentativas OAuth pendentes. Tente novamente em alguns minutos.');
  }

  const state = crypto.randomBytes(32).toString('base64url');
  oauthStates.set(state, { redirectUri, expiresAt: now + OAUTH_STATE_TTL_MS });
  return state;
}

export function consumeGoogleOAuthState(state: string, redirectUri: string): boolean {
  const now = Date.now();
  pruneOAuthStates(now);
  const record = oauthStates.get(state);
  if (!record || record.expiresAt <= now || record.redirectUri !== redirectUri) return false;
  oauthStates.delete(state);
  return true;
}

export function normalizeAvatar(avatar?: string): AvatarId {
  if (avatar && VALID_AVATARS.has(avatar)) {
    return avatar as AvatarId;
  }
  return 'terminal';
}

export async function issueSessionJwt(profile: UserProfile, userId?: string): Promise<string> {
  return new SignJWT({
    email: profile.email,
    name: profile.name,
    avatar: profile.avatar,
    domain: profile.domain,
    ...(userId ? { userId } : {}),
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(profile.email)
    .setIssuedAt()
    .setExpirationTime('12h')
    .sign(appConfig.jwtSecret);
}

export async function verifySessionJwt(token: string): Promise<SessionUser | null> {
  try {
    const { payload } = await jwtVerify(token, appConfig.jwtSecret);
    if (typeof payload.email !== 'string' || typeof payload.name !== 'string') {
      return null;
    }
    // Sem gate global de domínio: o acesso é governado por memberships e
    // convites das organizações (Fase 1, identity-access). Aqui apenas o
    // formato do e-mail é validado.
    const validation = normalizeEmailAddress(payload.email);
    if (!validation.valid) {
      return null;
    }
    return {
      email: validation.normalizedEmail,
      name: payload.name.trim() || validation.normalizedEmail.split('@')[0],
      avatar: normalizeAvatar(typeof payload.avatar === 'string' ? payload.avatar : undefined),
      domain: validation.domain,
      userId: typeof payload.userId === 'string' && payload.userId ? payload.userId : undefined,
    };
  } catch {
    return null;
  }
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Token de acesso ausente.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  const user = await verifySessionJwt(token);
  if (!user) {
    res.status(401).json({ error: 'Sessão inválida.' });
    return;
  }

  req.user = user;
  req.userId = user.userId;
  next();
}

export async function exchangeGoogleCodeForEmail(
  code: string,
  redirectUri: string,
): Promise<{ email: string; name: string; subject: string }> {
  if (!appConfig.googleClientId || !appConfig.googleClientSecret) {
    throw new Error('Credenciais Google OAuth não configuradas no servidor.');
  }

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: appConfig.googleClientId,
      client_secret: appConfig.googleClientSecret,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
    }),
  });

  if (!tokenRes.ok) {
    throw new Error('Falha ao validar código OAuth com o Google.');
  }

  const tokenData = (await tokenRes.json()) as { access_token?: string };
  if (!tokenData.access_token) {
    throw new Error('Token de acesso Google ausente.');
  }

  const userInfoRes = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
    headers: { Authorization: `Bearer ${tokenData.access_token}` },
  });

  if (!userInfoRes.ok) {
    throw new Error('Falha ao obter perfil Google.');
  }

  const userInfo = (await userInfoRes.json()) as {
    email?: string;
    verified_email?: boolean;
    name?: string;
    sub?: string;
  };

  if (!userInfo.email || !userInfo.verified_email) {
    throw new Error('E-mail Google não verificado.');
  }

  return {
    email: userInfo.email,
    name: userInfo.name || userInfo.email.split('@')[0],
    subject: userInfo.sub ?? '',
  };
}
