import { Router } from 'express';
import { appConfig } from '../config.ts';
import {
  type AuthenticatedRequest,
  exchangeGoogleCodeForEmail,
  issueSessionJwt,
  normalizeAvatar,
  requireAuth,
} from '../auth.ts';
import { validateCorporateEmail } from '../../src/shared/retroLogic.ts';
import type { UserProfile } from '../../src/shared/retroTypes.ts';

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
  if (!appConfig.googleClientId) {
    res.status(400).json({ error: 'GOOGLE_CLIENT_ID não configurado.' });
    return;
  }
  const redirectUri = String(req.query.redirectUri || `${appConfig.appUrl}/auth/callback`);
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.searchParams.set('client_id', appConfig.googleClientId);
  url.searchParams.set('redirect_uri', redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', 'openid email profile');
  url.searchParams.set('hd', appConfig.allowedDomain.split(',')[0].trim());
  url.searchParams.set('prompt', 'select_account');
  res.json({ url: url.toString() });
});

authRouter.post('/google/callback', async (req, res) => {
  try {
    const { code, redirectUri, avatar, nameOverride } = (req.body ?? {}) as {
      code?: string;
      redirectUri?: string;
      avatar?: string;
      nameOverride?: string;
    };

    if (!code) {
      res.status(400).json({ error: 'Código OAuth ausente.' });
      return;
    }

    const googleUser = await exchangeGoogleCodeForEmail(
      code,
      redirectUri || `${appConfig.appUrl}/auth/callback`,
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
