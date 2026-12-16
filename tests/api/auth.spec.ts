import { test, expect } from '../../framework/fixtures';
import { risk } from '../../framework/risks';
import type { ApiErrorBody } from '../../framework/types';

// Three ways to fail authentication, one 401 each. The error code is the contract; the
// messages differ by branch in app/api/auth.ts but aren't asserted, so wording can change freely.

test(
  'rejects a request with no token',
  { tag: ['@regression', risk.badInput] },
  async ({ anonymous }) => {
    // anonymous sends no Authorization header at all: auth.ts line 18 (the header regex fails).
    const response = await anonymous.raw.list();
    expect(response.status()).toBe(401);
    const { error } = (await response.json()) as ApiErrorBody;
    expect(error.code).toBe('unauthorized');
  },
);

test('rejects an unknown token', { tag: ['@regression', risk.badInput] }, async ({ request }) => {
  // A well-formed header with a token that matches no user: auth.ts line 24 (no row found).
  // The built-in request fixture is used because no fixture sends a wrong token, on purpose.
  const response = await request.get('/api/payments', {
    headers: { Authorization: 'Bearer not-a-real-token' },
  });
  expect(response.status()).toBe(401);
  const { error } = (await response.json()) as ApiErrorBody;
  expect(error.code).toBe('unauthorized');
});

test(
  'rejects a valid token in a malformed header',
  { tag: ['@regression', risk.badInput] },
  async ({ request, env }) => {
    // User A's REAL token, but with the wrong scheme. This proves the header format is checked,
    // not just the token: auth.ts line 18 again, reached with a header that is present but wrong.
    const response = await request.get('/api/payments', {
      headers: { Authorization: `Token ${env.users.a.token}` },
    });
    expect(response.status()).toBe(401);
    const { error } = (await response.json()) as ApiErrorBody;
    expect(error.code).toBe('unauthorized');
  },
);
