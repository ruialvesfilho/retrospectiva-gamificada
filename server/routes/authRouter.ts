import { Router } from 'express';
import { appConfig } from '../config.ts';
import {
  type AuthenticatedRequest,
  consumeGoogleOAuthState,
  exchangeGoogleCodeForEmail,
  expectedGoogleRedirectUri,
  issueGoogleOAuthState,
  issueSessionJwt,
  normalizeAvatar,
  requireAuth,
} from '../auth.ts';
import { validateCorporateEmail } from '../../src/shared/retroLogic.ts';
import type { UserProfile } from '../../src/shared/retroTypes.ts';
import { issueWebSocketTicket } from '../wsManager.ts';

export const authRouter = Router();

authRouter.get('/config', (_req, res) => {
  res.json({
    devMockAuth: appConfig.devMockAuth,
    googleEnabled: Boolean(appConfig.googleClientId && appConfig.googleClientSecret),
    allowedDomain: appConfig.allowedDomain,
  });
});

authRouter.post('/mock-login', async (req, res) => {
  if (!appConfig.devMockAuth) {
    res.status(403).json({ error: 'Modo DEV_MOCK_AUTH desabilitado neste ambiente.' });
    return;
  }

  const { email, name, avatar } = (req.body ?? {}) as {
    email?: string;
    name?: string;
    avatar?: string;
  };

  const validation = validateCorporateEmail(String(email ?? ''), appConfig.allowedDomain);
  if (!validation.valid) {
    res.status(403).json({ error: validation.error });
    return;
  }

  const cleanName =
    String(name ?? '').trim() ||
    validation.normalizedEmail
      .split('@')[0]
      .replace(/[._-]/g, ' ')
      .replace(/\b\w/g, (c) => c.toUpperCase());

  const profile: UserProfile = {
    email: validation.normalizedEmail,
    name: cleanName.slice(0, 60),
    avatar: normalizeAvatar(avatar),
    domain: validation.domain,
  };

  const token = await issueSessionJwt(profile);
  res.json({ token, user: profile });
});

authRouter.get('/google/url', (req, res) => {
  if (!appConfig.googleClientId || !appConfig.googleClientSecret) {
    res.status(400).json({ error: 'Credenciais GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET devem estar configuradas.' });
    return;
  }
  const redirectUri = expectedGoogleRedirectUri();
  const requestedRedirectUri = String(req.query.redirectUri || redirectUri);
  if (requestedRedirectUri !== redirectUri) {
    res.status(400).json({ error: 'Redirect URI OAuth inválido para este ambiente.' });
    return;
  }
  const state = issueGoogleOAuthState(redirectUri);
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.searchParams.set('client_id', appConfig.googleClientId);
  url.searchParams.set('redirect_uri', redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', 'openid email profile');
  url.searchParams.set('hd', appConfig.allowedDomain.split(',')[0].trim());
  url.searchParams.set('prompt', 'select_account');
  url.searchParams.set('state', state);
  res.json({ url: url.toString(), state });
});

authRouter.post('/google/callback', async (req, res) => {
  try {
    const { code, state, redirectUri, avatar, nameOverride } = (req.body ?? {}) as {
      code?: string;
      state?: string;
      redirectUri?: string;
      avatar?: string;
      nameOverride?: string;
    };

    if (!code || !state) {
      res.status(400).json({ error: 'Código ou estado OAuth ausente.' });
      return;
    }

    const expectedRedirectUri = expectedGoogleRedirectUri();
    const callbackRedirectUri = redirectUri || expectedRedirectUri;
    if (
      callbackRedirectUri !== expectedRedirectUri ||
      !consumeGoogleOAuthState(state, callbackRedirectUri)
    ) {
      res.status(400).json({ error: 'Estado OAuth inválido, expirado ou já utilizado.' });
      return;
    }

    const googleUser = await exchangeGoogleCodeForEmail(
      code,
      callbackRedirectUri,
    );

    const validation = validateCorporateEmail(googleUser.email, appConfig.allowedDomain);
    if (!validation.valid) {
      res.status(403).json({ error: validation.error });
      return;
    }

    const profile: UserProfile = {
      email: validation.normalizedEmail,
      name: String(nameOverride || googleUser.name).trim().slice(0, 60),
      avatar: normalizeAvatar(avatar),
      domain: validation.domain,
    };

    const token = await issueSessionJwt(profile);
    res.json({ token, user: profile });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Falha na autenticação Google.';
    res.status(400).json({ error: message });
  }
});

authRouter.post('/ws-ticket', requireAuth, (req: AuthenticatedRequest, res) => {
  const roomId = String(req.body?.roomId ?? '').trim();
  if (!roomId) {
    res.status(400).json({ error: 'Informe a sala para criar a conexão em tempo real.' });
    return;
  }

  const ticket = issueWebSocketTicket(roomId, req.user!);
  if (!ticket) {
    res.status(404).json({ error: 'Sala não encontrada.' });
    return;
  }
  res.json({ ticket, expiresInSeconds: 30 });
});

authRouter.get('/me', requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({ user: req.user });
});

authRouter.put('/profile', requireAuth, async (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const { name, avatar } = (req.body ?? {}) as { name?: string; avatar?: string };

  const updated: UserProfile = {
    ...user,
    name: String(name ?? user.name).trim().slice(0, 60) || user.name,
    avatar: avatar ? normalizeAvatar(avatar) : user.avatar,
  };

  const token = await issueSessionJwt(updated);
  res.json({ token, user: updated });
});
