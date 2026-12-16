import { test, expect } from '../../framework/fixtures';
import { risk } from '../../framework/risks';
import { paymentFactory } from '../../framework/factories/payment-factory';
import type { ApiErrorBody } from '../../framework/types';

// Refund limits (risk R2: a refund exceeds the captured amount). Setup uses the typed client;
// the refund under test uses raw, because the status code and error code are what we check.

test(
  'a refund over the captured amount is refused',
  { tag: ['@regression', risk.overRefund] },
  async ({ userA }) => {
    const payment = await userA.createPayment(paymentFactory({ amount_cents: 2500 }));
    await userA.capture(payment.id);

    const response = await userA.raw.refund(payment.id, { amount_cents: 2501 });
    expect(response.status()).toBe(409);
    const { error } = (await response.json()) as ApiErrorBody;
    expect(error.code).toBe('refund_exceeds_captured');
    expect(error.field).toBe('amount_cents');
  },
);

test(
  'a refund after a full refund is refused',
  { tag: ['@regression', risk.overRefund] },
  async ({ userA }) => {
    const payment = await userA.createPayment(paymentFactory());
    await userA.capture(payment.id);
    await userA.refund(payment.id); // no amount = refund everything

    // Status is now 'refunded', which isn't refundable, so this fails on state, not on amount.
    const response = await userA.raw.refund(payment.id, { amount_cents: 1 });
    expect(response.status()).toBe(409);
    const { error } = (await response.json()) as ApiErrorBody;
    expect(error.code).toBe('invalid_state');
  },
);

test(
  'a refund of 0 is rejected as invalid input',
  { tag: ['@regression', risk.moneyEdges] },
  async ({ userA }) => {
    const payment = await userA.createPayment(paymentFactory());
    await userA.capture(payment.id);

    // 400, not 409: the request itself is invalid, whatever state the payment is in.
    const response = await userA.raw.refund(payment.id, { amount_cents: 0 });
    expect(response.status()).toBe(400);
    const { error } = (await response.json()) as ApiErrorBody;
    expect(error.code).toBe('validation_error');
    expect(error.field).toBe('amount_cents');
  },
);

test(
  'an uncaptured payment cannot be refunded',
  { tag: ['@regression', risk.overRefund] },
  async ({ userA }) => {
    // Authorized only: no money has moved yet, so there's nothing to give back.
    const payment = await userA.createPayment(paymentFactory());

    const response = await userA.raw.refund(payment.id);
    expect(response.status()).toBe(409);
    const { error } = (await response.json()) as ApiErrorBody;
    expect(error.code).toBe('invalid_state');
  },
);
