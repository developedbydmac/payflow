import { test, expect } from '../../framework/fixtures';
import { risk } from '../../framework/risks';
import { paymentFactory } from '../../framework/factories/payment-factory';
import type { ApiErrorBody, Payment } from '../../framework/types';

test(
  'user can create and capture a payment',
  { tag: ['@smoke', risk.checkoutBroken] },
  async ({ userA }) => {
    const body = paymentFactory();

    // Create. The raw layer is used because the status code is part of what we check.
    const createResponse = await userA.raw.createPayment(body);
    expect(createResponse.status()).toBe(201);
    const created = (await createResponse.json()) as Payment;
    expect(created.status).toBe('authorized');
    expect(created.amount_cents).toBe(body.amount_cents);

    // Capture
    const captureResponse = await userA.raw.capture(created.id);
    expect(captureResponse.status()).toBe(200);
    const captured = (await captureResponse.json()) as Payment;
    expect(captured.status).toBe('captured');
    expect(captured.captured_cents).toBe(body.amount_cents);
  },
);

test(
  'user can partially then fully refund a captured payment',
  { tag: ['@regression', risk.overRefund] },
  async ({ userA }) => {
    // Setup uses the typed layer: it throws with the HTTP status if create or capture breaks.
    // Explicit amount, so the 1000 refund below is visibly partial.
    const body = paymentFactory({ amount_cents: 2500 });
    const payment = await userA.createPayment(body);
    await userA.capture(payment.id);

    // Partial refund. Raw layer, because the status code is part of what we check.
    const partialResponse = await userA.raw.refund(payment.id, { amount_cents: 1000 });
    expect(partialResponse.status()).toBe(201);
    const partial = (await partialResponse.json()) as Payment;
    expect(partial.status).toBe('partially_refunded');
    expect(partial.refunded_cents).toBe(1000);

    // No body means "refund whatever is left".
    const fullResponse = await userA.raw.refund(payment.id);
    expect(fullResponse.status()).toBe(201);
    const full = (await fullResponse.json()) as Payment;
    expect(full.status).toBe('refunded');
    expect(full.refunded_cents).toBe(body.amount_cents);
  },
);

test(
  'a declined card returns 402 and the payment is recorded as declined',
  { tag: ['@regression', risk.moneyEdges] },
  async ({ userA }) => {
    // 666 is the amount the fake processor always declines.
    const payment = await userA.createPayment(paymentFactory({ amount_cents: 666 }));

    const response = await userA.raw.capture(payment.id);
    expect(response.status()).toBe(402);
    const { error } = (await response.json()) as ApiErrorBody;
    expect(error.code).toBe('card_declined');

    // The 402 alone doesn't prove the decline was saved. There's no GET-one endpoint,
    // so check that the payment shows up under the declined filter. limit 100 keeps it on
    // the first page even when parallel tests create other declined payments.
    const declined = await userA.list({ status: 'declined', limit: 100 });
    expect(declined.map((p) => p.id)).toContain(payment.id);
  },
);
