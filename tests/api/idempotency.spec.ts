import { randomUUID } from 'node:crypto';
import { test, expect } from '../../framework/fixtures';
import { risk } from '../../framework/risks';
import { paymentFactory } from '../../framework/factories/payment-factory';
import type { ApiErrorBody, Payment } from '../../framework/types';

// Every test makes its own key with a UUID. A fixed key like 'test-1' already exists from
// earlier runs, so the "first" call would get 200 instead of 201, and parallel workers would collide.

test(
  'the same key and body returns the original payment',
  { tag: ['@regression', risk.doubleCharge] },
  async ({ userA }) => {
    const key = `idem-${randomUUID()}`;
    // Build the body ONCE. paymentFactory() adds a unique description, so a second call would be
    // a different body and get 409 instead of a replay.
    const body = paymentFactory();

    const first = await userA.raw.createPayment(body, { idempotencyKey: key });
    expect(first.status()).toBe(201);
    const created = (await first.json()) as Payment;

    // The retry: same key, same body. 200 (not 201) means nothing new was created.
    const retry = await userA.raw.createPayment(body, { idempotencyKey: key });
    expect(retry.status()).toBe(200);
    const replayed = (await retry.json()) as Payment;
    expect(replayed.id).toBe(created.id);
  },
);

test(
  'the same key with a different body is refused',
  { tag: ['@regression', risk.doubleCharge] },
  async ({ userA }) => {
    const key = `idem-${randomUUID()}`;
    const body = paymentFactory({ amount_cents: 2500 });

    const first = await userA.raw.createPayment(body, { idempotencyKey: key });
    expect(first.status()).toBe(201);

    // Same key, different amount: the server can't tell which one the client meant, so it refuses.
    const conflict = await userA.raw.createPayment(
      { ...body, amount_cents: 3000 },
      { idempotencyKey: key },
    );
    expect(conflict.status()).toBe(409);
    const { error } = (await conflict.json()) as ApiErrorBody;
    expect(error.code).toBe('idempotency_conflict');
  },
);

test(
  'two users can use the same key independently',
  { tag: ['@regression', risk.doubleCharge, risk.crossUser] },
  async ({ userA, userB }) => {
    // Keys are unique per user (UNIQUE (user_id, idempotency_key)), not globally.
    const key = `idem-${randomUUID()}`;
    const body = paymentFactory();

    const responseA = await userA.raw.createPayment(body, { idempotencyKey: key });
    const responseB = await userB.raw.createPayment(body, { idempotencyKey: key });
    expect(responseA.status()).toBe(201);
    expect(responseB.status()).toBe(201);

    const paymentA = (await responseA.json()) as Payment;
    const paymentB = (await responseB.json()) as Payment;
    expect(paymentA.id).not.toBe(paymentB.id);
  },
);
