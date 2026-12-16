import { test, expect } from '../../framework/fixtures';
import { risk } from '../../framework/risks';
import { paymentFactory } from '../../framework/factories/payment-factory';
import type { ApiErrorBody } from '../../framework/types';

// Each case starts from a valid body and breaks exactly one field, so the 400 can only come
// from that field. The spread (not paymentFactory({...})) lets a case hold invalid types like 'abc'.
const cases = [
  // amount_cents: the boundaries (0 and 1,000,001), then wrong kinds of number
  {
    name: 'amount 0',
    body: { ...paymentFactory(), amount_cents: 0 },
    field: 'amount_cents',
    risk: risk.moneyEdges,
  },
  {
    name: 'amount -1',
    body: { ...paymentFactory(), amount_cents: -1 },
    field: 'amount_cents',
    risk: risk.moneyEdges,
  },
  {
    name: 'amount 10.5',
    body: { ...paymentFactory(), amount_cents: 10.5 },
    field: 'amount_cents',
    risk: risk.moneyEdges,
  },
  {
    name: 'amount "abc"',
    body: { ...paymentFactory(), amount_cents: 'abc' },
    field: 'amount_cents',
    risk: risk.moneyEdges,
  },
  {
    name: 'amount 1,000,001',
    body: { ...paymentFactory(), amount_cents: 1000001 },
    field: 'amount_cents',
    risk: risk.moneyEdges,
  },
  // currency: unsupported, and the right code in the wrong case
  {
    name: 'currency JPY',
    body: { ...paymentFactory(), currency: 'JPY' },
    field: 'currency',
    risk: risk.badInput,
  },
  {
    name: 'currency usd (lowercase)',
    body: { ...paymentFactory(), currency: 'usd' },
    field: 'currency',
    risk: risk.badInput,
  },
];

for (const { name, body, field, risk: caseRisk } of cases) {
  test(`rejects ${name}`, { tag: ['@regression', caseRisk] }, async ({ userA }) => {
    const response = await userA.raw.createPayment(body);
    expect(response.status()).toBe(400);
    const { error } = (await response.json()) as ApiErrorBody;
    expect(error.code).toBe('validation_error');
    expect(error.field).toBe(field);
  });
}

// The problem is in a header, not the body, so this lives outside the loop. The body is valid
// on purpose: the missing key is the only possible reason for the 400.
test(
  'rejects a missing Idempotency-Key',
  { tag: ['@regression', risk.doubleCharge, risk.badInput] },
  async ({ userA }) => {
    // null tells the client to leave the header out entirely.
    const response = await userA.raw.createPayment(paymentFactory(), { idempotencyKey: null });
    expect(response.status()).toBe(400);
    const { error } = (await response.json()) as ApiErrorBody;
    expect(error.code).toBe('validation_error');
    expect(error.field).toBe('idempotency_key');
  },
);

// The other side of each boundary. With 0 and 1,000,001 rejected above, these catch an
// off-by-one such as `<= 1` or `< MAX` in the validation.
for (const amount of [1, 1000000]) {
  test(`accepts amount ${amount}`, { tag: ['@regression', risk.moneyEdges] }, async ({ userA }) => {
    const response = await userA.raw.createPayment(paymentFactory({ amount_cents: amount }));
    expect(response.status()).toBe(201);
  });
}
