import { randomUUID } from 'node:crypto';
import escapeHtml from 'escape-html';
import express, { Router, type Request, type Response } from 'express';
import type { Pool } from 'pg';
import { config, sha256 } from '../db/client';

/**
 * The two pages, server-rendered with no frontend framework.
 *
 * Design: the pages are a thin client of the public JSON API. Form handlers call `/api/...` over
 * HTTP with the signed-in user's token, exactly like any other client. Every business rule
 * (validation, idempotency, row locks, the ledger) lives in one place, the API, and the pages
 * can't bypass it.
 */

export const TOKEN_COOKIE = 'pf_token';

const STATUSES = ['authorized', 'captured', 'partially_refunded', 'refunded', 'declined'];
const KNOWN_STATUSES = new Set(STATUSES);
const REFUNDABLE = new Set(['captured', 'partially_refunded']);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CURRENCIES = ['USD', 'EUR', 'GBP'];

interface ApiPayment {
  id: string;
  amount_cents: number;
  currency: string;
  status: string;
  created_at: string;
}

interface ApiError {
  error: { code: string; message: string; field?: string };
}

interface PageUser {
  name: string;
  token: string;
}

export function pagesRouter(pool: Pool): Router {
  const router = Router();
  // HTML forms post urlencoded bodies. Parsed here only, so the JSON API stays JSON-only.
  router.use(express.urlencoded({ extended: false }));

  router.get('/', (_req, res) => res.redirect('/dashboard'));

  // Manual sign-in for local use only. Tests use Playwright's saved auth state instead.
  router.get('/dev/login/:user', (req, res) => {
    if (process.env.NODE_ENV === 'production') {
      res.status(404).send(page('Not found', '<p>Not found.</p>'));
      return;
    }
    const tokens: Record<string, string> = { user_a: config.userAToken, user_b: config.userBToken };
    const token = tokens[req.params.user];
    if (!token) {
      res.status(404).send(page('Not found', '<p>Unknown user. Use user_a or user_b.</p>'));
      return;
    }
    res.cookie(TOKEN_COOKIE, token, { httpOnly: true, sameSite: 'lax', path: '/' });
    res.redirect('/dashboard');
  });

  // ---------- /checkout ----------

  router.get('/checkout', async (req, res) => {
    const user = await pageUser(pool, req, res);
    if (!user) return;
    res.send(checkoutPage({ key: randomUUID(), values: {}, errors: {} }));
  });

  router.post('/checkout', async (req, res) => {
    const user = await pageUser(pool, req, res);
    if (!user) return;

    const form = formBody(req);
    const values = {
      amount: formField(form, 'amount_cents'),
      currency: formField(form, 'currency'),
      description: formField(form, 'description'),
    };
    // The key is rendered into the form, so a double-clicked Pay button sends the same key twice
    // and the API replays the first payment instead of creating a second one.
    const key = formField(form, 'idempotency_key') || randomUUID();

    const created = await callApi(req, user, 'POST', '/payments', toCreateBody(values), key);
    if (created.status !== 201 && created.status !== 200) {
      const { error } = created.body as ApiError;
      // Nothing was stored for this key on a 400, but a fresh key keeps every retry unambiguous.
      res.status(created.status).send(
        checkoutPage({
          key: randomUUID(),
          values,
          errors: { [error.field ?? 'form']: error.message },
        }),
      );
      return;
    }

    let payment = created.body as ApiPayment;
    // A replay of an already-captured payment (double submit) is a success, not an error.
    if (payment.status === 'authorized') {
      const captured = await callApi(req, user, 'POST', `/payments/${payment.id}/capture`);
      if (captured.status !== 200) {
        const { error } = captured.body as ApiError;
        res
          .status(captured.status)
          .send(checkoutPage({ key: randomUUID(), values, errors: { form: error.message } }));
        return;
      }
      payment = captured.body as ApiPayment;
    } else if (payment.status === 'declined') {
      res
        .status(402)
        .send(
          checkoutPage({ key: randomUUID(), values, errors: { form: 'The card was declined' } }),
        );
      return;
    }

    res.status(201).send(confirmationPage(payment));
  });

  // ---------- /dashboard ----------

  router.get('/dashboard', async (req, res) => {
    const user = await pageUser(pool, req, res);
    if (!user) return;
    await renderDashboard(req, res, user, statusFilter(req.query.status));
  });

  router.post('/dashboard/payments/:id/refund', async (req, res) => {
    const user = await pageUser(pool, req, res);
    if (!user) return;
    const filter = statusFilter(formBody(req).status);
    // Only a real payment ID goes into the API path, so a crafted ID can't steer the call elsewhere.
    if (!UUID.test(req.params.id)) {
      await renderDashboard(req, res, user, filter, 'Payment not found', 404);
      return;
    }

    // No body: refund whatever is left. The API checks ownership, state and limits.
    const refunded = await callApi(
      req,
      user,
      'POST',
      `/payments/${encodeURIComponent(req.params.id)}/refunds`,
    );
    if (refunded.status !== 201) {
      const { error } = refunded.body as ApiError;
      await renderDashboard(req, res, user, filter, error.message, refunded.status);
      return;
    }
    res.redirect(filter ? `/dashboard?status=${filter}` : '/dashboard');
  });

  return router;
}

// ---------- helpers ----------

/** Signs the page request in from the pf_token cookie, or answers 401 and returns undefined. */
async function pageUser(pool: Pool, req: Request, res: Response): Promise<PageUser | undefined> {
  const token = readCookie(req, TOKEN_COOKIE);
  if (token) {
    const { rows } = await pool.query<{ name: string }>(
      'SELECT name FROM users WHERE token_hash = $1',
      [sha256(token)],
    );
    if (rows[0]) return { name: rows[0].name, token };
  }
  res
    .status(401)
    .send(
      page(
        'Not signed in',
        '<p data-testid="not-signed-in">Not signed in. Locally, visit <code>/dev/login/user_a</code>.</p>',
      ),
    );
  return undefined;
}

function formBody(req: Request): Record<string, unknown> {
  return (req.body ?? {}) as Record<string, unknown>;
}

/** A form value as a string; anything else (missing, repeated, nested) counts as empty. */
function formField(form: Record<string, unknown>, name: string): string {
  const value = form[name];
  return typeof value === 'string' ? value : '';
}

function readCookie(req: Request, name: string): string | undefined {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return decodeURIComponent(v.join('='));
  }
  return undefined;
}

/** Calls this same server's JSON API as the signed-in user. */
async function callApi(
  req: Request,
  user: PageUser,
  method: 'GET' | 'POST',
  path: string,
  body?: unknown,
  idempotencyKey?: string,
): Promise<{ status: number; body: unknown }> {
  const headers: Record<string, string> = { Authorization: `Bearer ${user.token}` };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;
  const response = await fetch(`http://127.0.0.1:${req.socket.localPort}/api${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() };
}

/** Builds the API create body from the checkout form. */
function toCreateBody(values: { amount: string; currency: string; description: string }) {
  return {
    amount_cents: toAmount(values.amount),
    currency: values.currency,
    description: values.description.trim() === '' ? undefined : values.description,
  };
}

/** Form fields are strings: send a number as a number and anything else as-is, so the API judges it. */
function toAmount(raw: string): number | string | undefined {
  const amount = raw.trim();
  if (amount === '') return undefined;
  const asNumber = Number(amount);
  return Number.isFinite(asNumber) ? asNumber : amount;
}

function statusFilter(value: unknown): string | undefined {
  return typeof value === 'string' && KNOWN_STATUSES.has(value) ? value : undefined;
}

async function renderDashboard(
  req: Request,
  res: Response,
  user: PageUser,
  filter: string | undefined,
  error?: string,
  status = 200,
) {
  const query = filter ? `?status=${filter}&limit=100` : '?limit=100';
  const list = await callApi(req, user, 'GET', `/payments${query}`);
  const payments = (list.body as { data: ApiPayment[] }).data;
  res.status(status).send(dashboardPage(user, payments, filter, error));
}

/** HTML-escapes anything shown on a page, using the same escaper Express itself uses. */
function escape(value: unknown): string {
  return escapeHtml(String(value));
}

function money(cents: number, currency: string): string {
  return `${(cents / 100).toFixed(2)} ${currency}`;
}

// ---------- HTML ----------

function page(title: string, body: string): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)} · PayFlow</title>
<style>
  body { font-family: system-ui, sans-serif; max-width: 860px; margin: 2rem auto; padding: 0 1rem; color: #1a1a1a; }
  nav a { margin-right: 1rem; }
  label { display: block; margin-top: 1rem; font-weight: 600; }
  input, select { font: inherit; padding: .4rem; }
  button { font: inherit; padding: .4rem .9rem; cursor: pointer; }
  .error { color: #b00020; margin: .25rem 0 0; }
  .panel { border: 1px solid #2e7d32; background: #f1f8f1; padding: 1rem; margin-top: 1rem; }
  table { border-collapse: collapse; width: 100%; margin-top: 1rem; }
  th, td { text-align: left; border-bottom: 1px solid #ddd; padding: .5rem; font-size: .95rem; }
  code { font-size: .85rem; }
</style>
</head>
<body>
<nav>
  <a href="/checkout" data-testid="nav-checkout">Checkout</a>
  <a href="/dashboard" data-testid="nav-dashboard">Dashboard</a>
</nav>
${body}
</body>
</html>`;
}

function fieldError(errors: Record<string, string>, field: string): string {
  const message = errors[field];
  return message
    ? `<p class="error" data-testid="${field.replaceAll('_', '-')}-error">${escape(message)}</p>`
    : '';
}

function checkoutPage(state: {
  key: string;
  values: { amount?: string; currency?: string; description?: string };
  errors: Record<string, string>;
}): string {
  const { key, values, errors } = state;
  const currency = values.currency || 'USD';
  const options = CURRENCIES.map(
    (c) => `<option value="${c}"${c === currency ? ' selected' : ''}>${c}</option>`,
  ).join('');
  // Errors without a field (a decline, a conflict) go next to the Pay button.
  const formError = errors.form
    ? `<p class="error" data-testid="checkout-error">${escape(errors.form)}</p>`
    : '';
  return page(
    'Checkout',
    `<h1>Checkout</h1>
<form method="post" action="/checkout" data-testid="checkout-form">
  <input type="hidden" name="idempotency_key" value="${escape(key)}">
  <label for="amount">Amount (cents)</label>
  <input id="amount" name="amount_cents" inputmode="numeric" value="${escape(values.amount ?? '')}" data-testid="amount-input">
  ${fieldError(errors, 'amount_cents')}
  <label for="currency">Currency</label>
  <select id="currency" name="currency" data-testid="currency-select">${options}</select>
  ${fieldError(errors, 'currency')}
  <label for="description">Description</label>
  <input id="description" name="description" value="${escape(values.description ?? '')}" data-testid="description-input">
  ${fieldError(errors, 'description')}
  <p><button type="submit" data-testid="pay-button">Pay</button></p>
  ${formError}
</form>`,
  );
}

function confirmationPage(payment: ApiPayment): string {
  return page(
    'Payment confirmed',
    `<h1>Checkout</h1>
<div class="panel" data-testid="confirmation">
  <p><strong>Payment confirmed</strong></p>
  <p>ID: <code data-testid="confirmation-id">${escape(payment.id)}</code></p>
  <p>Status: <span data-testid="confirmation-status">${escape(payment.status)}</span></p>
  <p>Amount: ${escape(money(payment.amount_cents, payment.currency))}</p>
</div>
<p><a href="/checkout" data-testid="new-payment-link">Make another payment</a></p>`,
  );
}

function dashboardPage(
  user: PageUser,
  payments: ApiPayment[],
  filter: string | undefined,
  error?: string,
): string {
  const options = ['', ...STATUSES]
    .map(
      (s) =>
        `<option value="${s}"${s === (filter ?? '') ? ' selected' : ''}>${s || 'all'}</option>`,
    )
    .join('');
  const rows = payments
    .map((p) => {
      const refund = REFUNDABLE.has(p.status)
        ? `<form method="post" action="/dashboard/payments/${escape(p.id)}/refund">
             <input type="hidden" name="status" value="${escape(filter ?? '')}">
             <button type="submit" data-testid="refund-button">Refund</button>
           </form>`
        : '';
      return `<tr data-testid="payment-row" data-payment-id="${escape(p.id)}">
  <td><code data-testid="payment-id">${escape(p.id)}</code></td>
  <td data-testid="payment-amount">${escape(money(p.amount_cents, p.currency))}</td>
  <td data-testid="payment-currency">${escape(p.currency)}</td>
  <td data-testid="payment-status">${escape(p.status)}</td>
  <td data-testid="payment-created">${escape(new Date(p.created_at).toISOString())}</td>
  <td>${refund}</td>
</tr>`;
    })
    .join('\n');
  const errorBanner = error
    ? `<p class="error" data-testid="dashboard-error">${escape(error)}</p>`
    : '';
  const table = payments.length
    ? `<table data-testid="payments-table">
<thead><tr><th>ID</th><th>Amount</th><th>Currency</th><th>Status</th><th>Created</th><th></th></tr></thead>
<tbody>
${rows}
</tbody>
</table>`
    : '<p data-testid="no-payments">No payments.</p>';
  return page(
    'Dashboard',
    `<h1>Dashboard</h1>
<p>Signed in as <strong data-testid="signed-in-user">${escape(user.name)}</strong></p>
<form method="get" action="/dashboard">
  <label for="status">Status</label>
  <select id="status" name="status" data-testid="status-filter">${options}</select>
  <button type="submit" data-testid="filter-button">Filter</button>
</form>
${errorBanner}
${table}`,
  );
}
