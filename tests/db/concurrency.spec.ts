import { randomUUID } from 'node:crypto';
import { test, expect } from '../../framework/fixtures';
import { risk } from '../../framework/risks';
import { paymentFactory } from '../../framework/factories/payment-factory';
import type { Payment } from '../../framework/types';

// Risk R1: a duplicate request charges twice. A client retrying on a slow network can send the
// same create several times at once. Checking first and inserting second would race; the
// UNIQUE (user_id, idempotency_key) constraint plus ON CONFLICT DO NOTHING must make exactly one win.

test(
  '5 concurrent creates with one key store exactly one payment',
  { tag: ['@regression', risk.doubleCharge] },
  async ({ userA, db, env }) => {
    const key = `concurrent-${randomUUID()}`;
    const body = paymentFactory();

    // Fire all 5 before awaiting any of them, so they really overlap in the database.
    const responses = await Promise.all(
      Array.from({ length: 5 }, () => userA.raw.createPayment(body, { idempotencyKey: key })),
    );

    // Exactly one request created the payment (201); the other four were replays (200).
    const statuses = responses.map((r) => r.status()).sort();
    expect(statuses).toEqual([200, 200, 200, 200, 201]);

    // Every response points at the same payment.
    const payments = (await Promise.all(responses.map((r) => r.json()))) as Payment[];
    expect(new Set(payments.map((p) => p.id)).size).toBe(1);

    // And the database agrees: one row, one authorize entry.
    expect(await db.countPaymentsWithKey(env.users.a.name, key)).toBe(1);
    expect(await db.ledgerFor(payments[0]!.id)).toEqual([
      { type: 'authorize', amount_cents: body.amount_cents },
    ]);
  },
);

// Risks R2 and R6: the same capture or refund arriving twice at once. Capture and refund read the
// payment, check its status and amounts, then write. Without SELECT ... FOR UPDATE, both requests
// could read the same state, both pass the check, and both write.

test(
  '2 concurrent captures of one payment capture it once',
  { tag: ['@regression', risk.moneyEdges, risk.ledgerMismatch] },
  async ({ userA, db }) => {
    const payment = await userA.createPayment(paymentFactory({ amount_cents: 2500 }));

    const responses = await Promise.all([
      userA.raw.capture(payment.id),
      userA.raw.capture(payment.id),
    ]);

    // One wins; the other waits for the lock, then sees 'captured' and is refused.
    expect(responses.map((r) => r.status()).sort()).toEqual([200, 409]);
    expect((await db.paymentRow(payment.id))?.captured_cents).toBe(2500);
    expect(await db.ledgerFor(payment.id)).toEqual([
      { type: 'authorize', amount_cents: 2500 },
      { type: 'capture', amount_cents: 2500 },
    ]);
  },
);

test(
  '3 concurrent refunds never refund more than was captured',
  { tag: ['@regression', risk.overRefund, risk.ledgerMismatch] },
  async ({ userA, db }) => {
    const payment = await userA.createPayment(paymentFactory({ amount_cents: 2500 }));
    await userA.capture(payment.id);

    // 3 × 1000 = 3000 asked for, 2500 available: exactly two can fit.
    const responses = await Promise.all(
      Array.from({ length: 3 }, () => userA.raw.refund(payment.id, { amount_cents: 1000 })),
    );

    expect(responses.map((r) => r.status()).sort()).toEqual([201, 201, 409]);
    const row = await db.paymentRow(payment.id);
    expect(row?.refunded_cents).toBe(2000);
    const refunds = (await db.ledgerFor(payment.id)).filter((e) => e.type === 'refund');
    expect(refunds).toEqual([
      { type: 'refund', amount_cents: 1000 },
      { type: 'refund', amount_cents: 1000 },
    ]);
  },
);
