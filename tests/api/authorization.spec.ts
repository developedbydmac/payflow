import { test, expect } from '../../framework/fixtures';
import { risk } from '../../framework/risks';
import { paymentFactory } from '../../framework/factories/payment-factory';

// Authorization (risk R4: a user reads or changes another user's payment). User A owns the
// payment; user B tries to touch it. B must get 404, not 403: a 403 would confirm the ID exists.

test(
  "another user cannot capture someone else's payment",
  { tag: ['@regression', risk.crossUser] },
  async ({ userA, userB }) => {
    // Left uncaptured on purpose: without the owner check, B's capture would succeed (200).
    const payment = await userA.createPayment(paymentFactory());

    const response = await userB.raw.capture(payment.id);
    expect(response.status()).toBe(404);

    // And A's payment is untouched.
    const aPayments = await userA.list({ status: 'authorized', limit: 100 });
    expect(aPayments.map((p) => p.id)).toContain(payment.id);
  },
);

test(
  "another user cannot refund someone else's payment",
  { tag: ['@regression', risk.crossUser] },
  async ({ userA, userB }) => {
    const payment = await userA.createPayment(paymentFactory());
    await userA.capture(payment.id);

    const response = await userB.raw.refund(payment.id);
    expect(response.status()).toBe(404);

    // And A's payment is still fully captured.
    const aPayments = await userA.list({ status: 'captured', limit: 100 });
    expect(aPayments.map((p) => p.id)).toContain(payment.id);
  },
);

test(
  "another user's list never includes someone else's payment",
  { tag: ['@regression', risk.crossUser] },
  async ({ userA, userB }) => {
    const payment = await userA.createPayment(paymentFactory());

    const bPayments = await userB.list({ limit: 100 });
    expect(bPayments.map((p) => p.id)).not.toContain(payment.id);
  },
);
