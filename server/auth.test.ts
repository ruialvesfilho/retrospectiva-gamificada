import test from 'node:test';
import assert from 'node:assert/strict';

process.env.APP_URL = 'http://localhost:3000';

const {
  consumeGoogleOAuthState,
  expectedGoogleRedirectUri,
  issueGoogleOAuthState,
} = await import('./auth.ts');

test('Google OAuth state is redirect-bound and single-use', () => {
  const redirectUri = expectedGoogleRedirectUri();
  const state = issueGoogleOAuthState(redirectUri);

  assert.equal(consumeGoogleOAuthState(state, `${redirectUri}/unexpected`), false);
  assert.equal(consumeGoogleOAuthState(state, redirectUri), true);
  assert.equal(consumeGoogleOAuthState(state, redirectUri), false);

  const freshState = issueGoogleOAuthState(redirectUri);
  assert.equal(consumeGoogleOAuthState(freshState, redirectUri), true);
  assert.equal(consumeGoogleOAuthState(freshState, redirectUri), false);
});

test('Google OAuth state rejects unconfigured redirect URIs', () => {
  assert.throws(() => issueGoogleOAuthState('https://attacker.example/auth/callback'), /Redirect URI OAuth/);
});
