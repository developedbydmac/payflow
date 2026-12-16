import { randomUUID } from 'node:crypto';
import { test, expect } from '../../framework/fixtures';
import { risk } from '../../framework/risks';
import { paymentFactory } from '../../framework/factories/payment-factory';

// Database assertions (risk R3: the ledger disagrees with the payment state). Each test acts
// through the API, then checks what Postgres actually stored for its own payment ID only.
// "A passing page or response cannot hide a wrong balance."

test(
  'a capture writes exactly one authorize and one capture entry',
  { tag: ['@regression', risk.ledgerMismatch] },
  async ({ userA, db }) => {
    const payment = await userA.createPayment(paymentFactory({ amount_cents: 2500 }));
    await userA.capture(payment.id);

    // Ledger rules 1 and 2: one authorize and one capture, each equal to the amount.
    expect(await db.ledgerFor(payment.id)).toEqual([
      { type: 'authorize', amount_cents: 2500 },
      { type: 'capture', amount_cents: 2500 },
    ]);
    const row = await db.paymentRow(payment.id);
    expect(row?.status).toBe('captured');
    expect(row?.captured_cents).toBe(2500);
  },
);

test(
  'refund entries add up to refunded_cents and never exceed captured_cents',
  { tag: ['@regression', risk.ledgerMismatch, risk.overRefund] },
  async ({ userA, db }) => {
    const payment = await userA.createPayment(paymentFactory({ amount_cents: 2500 }));
    await userA.capture(payment.id);
    await userA.refund(payment.id, 1000);
    await userA.refund(payment.id); // the remaining 1500

    const refunds = (await db.ledgerFor(payment.id)).filter((e) => e.type === 'refund');
    expect(refunds.map((e) => e.amount_cents)).toEqual([1000, 1500]);

    // Ledger rule 3: the entries and the payment's own total agree, and stay within the capture.
    const refundTotal = refunds.reduce((sum, e) => sum + e.amount_cents, 0);
    const row = await db.paymentRow(payment.id);
    expect(row?.refunded_cents).toBe(refundTotal);
    expect(refundTotal).toBeLessThanOrEqual(row!.captured_cents);
    expect(row?.status).toBe('refunded');
  },
);

test(
  'a declined capture writes no capture entry',
  { tag: ['@regression', risk.ledgerMismatch] },
  async ({ userA, db }) => {
    const payment = await userA.createPayment(paymentFactory({ amount_cents: 666 }));
    const response = await userA.raw.capture(payment.id);
    expect(response.status()).toBe(402);

    // Only the authorize entry: no money moved, so the ledger must not say it did.
    expect(await db.ledgerFor(payment.id)).toEqual([{ type: 'authorize', amount_cents: 666 }]);
    const row = await db.paymentRow(payment.id);
    expect(row?.status).toBe('declined');
    expect(row?.captured_cents).toBe(0);
  },
);

test(
  'the same key twice stores one payment and one authorize entry',
  { tag: ['@regression', risk.ledgerMismatch, risk.doubleCharge] },
  async ({ userA, db, env }) => {
    const key = `db-idem-${randomUUID()}`;
    const body = paymentFactory();

    const first = await userA.createPayment(body, { idempotencyKey: key });
    const replay = await userA.createPayment(body, { idempotencyKey: key });
    expect(replay.id).toBe(first.id);

    // The API said "same payment"; the database confirms nothing was duplicated.
    expect(await db.countPaymentsWithKey(env.users.a.name, key)).toBe(1);
    expect(await db.ledgerFor(first.id)).toEqual([
      { type: 'authorize', amount_cents: body.amount_cents },
    ]);
  },
);
