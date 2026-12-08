import { randomUUID } from 'node:crypto';
import { test, expect } from '../../framework/fixtures';
import { paymentFactory } from '../../framework/factories/payment-factory';
import type { Payment } from '../../framework/types';

// Risk R1: a duplicate request charges twice. A client retrying on a slow network can send the
// same create several times at once. Checking first and inserting second would race; the
// UNIQUE (user_id, idempotency_key) constraint plus ON CONFLICT DO NOTHING must make exactly one win.

test(
  '5 concurrent creates with one key store exactly one payment',
  { tag: '@regression' },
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
