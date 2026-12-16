import { test, expect } from '../../framework/fixtures';
import { risk } from '../../framework/risks';
import { paymentFactory } from '../../framework/factories/payment-factory';
import type { ApiErrorBody } from '../../framework/types';

// Risk R6: money edge cases. Creating with 0, -1, 10.5 and the limits is covered in
// payment-validation.spec.ts; these cover the edges of capture and refund.

// The database side (exactly one capture entry, even when both captures race) is in
// tests/db/concurrency.spec.ts.
test(
  'a second capture is refused',
  { tag: ['@regression', risk.moneyEdges] },
  async ({ userA }) => {
    const payment = await userA.createPayment(paymentFactory());
    await userA.capture(payment.id);

    const response = await userA.raw.capture(payment.id);
    expect(response.status()).toBe(409);
    const { error } = (await response.json()) as ApiErrorBody;
    expect(error.code).toBe('invalid_state');
  },
);

test(
  'a declined payment cannot be captured again',
  { tag: ['@regression', risk.moneyEdges] },
  async ({ userA }) => {
    // 666 is the fake processor's "decline" amount (docs/spec.md).
    const payment = await userA.createPayment(paymentFactory({ amount_cents: 666 }));
    expect((await userA.raw.capture(payment.id)).status()).toBe(402);

    // A retry must not slip a declined card through.
    const response = await userA.raw.capture(payment.id);
    expect(response.status()).toBe(409);
    const { error } = (await response.json()) as ApiErrorBody;
    expect(error.code).toBe('invalid_state');
  },
);

// Refund amounts that aren't a positive whole number of cents. (0 is in refunds.spec.ts.)
for (const amount of [-1, 10.5]) {
  test(
    `a refund of ${amount} is rejected as invalid input`,
    { tag: ['@regression', risk.moneyEdges] },
    async ({ userA }) => {
      const payment = await userA.createPayment(paymentFactory());
      await userA.capture(payment.id);

      const response = await userA.raw.refund(payment.id, { amount_cents: amount });
      expect(response.status()).toBe(400);
      const { error } = (await response.json()) as ApiErrorBody;
      expect(error.code).toBe('validation_error');
      expect(error.field).toBe('amount_cents');
    },
  );
}

test(
  'a refund with no amount refunds exactly what is left',
  { tag: ['@regression', risk.moneyEdges, risk.overRefund] },
  async ({ userA }) => {
    const payment = await userA.createPayment(paymentFactory({ amount_cents: 2500 }));
    await userA.capture(payment.id);
    await userA.refund(payment.id, 1000);

    // Omitted amount means "the rest": 1500, not the original 2500.
    const refunded = await userA.refund(payment.id);
    expect(refunded.status).toBe('refunded');
    expect(refunded.refunded_cents).toBe(2500);
  },
);

test(
  'the maximum amount can be captured and fully refunded',
  { tag: ['@regression', risk.moneyEdges] },
  async ({ userA }) => {
    // The upper limit through the whole flow, not only at create: catches a column or a sum
    // that overflows or truncates at the top of the range.
    const payment = await userA.createPayment(paymentFactory({ amount_cents: 1000000 }));
    const captured = await userA.capture(payment.id);
    expect(captured.captured_cents).toBe(1000000);

    const refunded = await userA.refund(payment.id);
    expect(refunded.status).toBe('refunded');
    expect(refunded.refunded_cents).toBe(1000000);
  },
);
