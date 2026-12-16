import { test, expect } from '../../framework/fixtures';
import { risk } from '../../framework/risks';

// UI tests cover the user's path through the page. The business rules behind it (limits,
// idempotency, the ledger) are already proven at the API and database layers; not repeated here.

test(
  'a user can pay and sees the confirmation',
  { tag: ['@smoke', risk.checkoutBroken] },
  async ({ checkout }) => {
    await checkout.goto();
    await checkout.pay({ amountCents: '1500', currency: 'USD', description: 'ui checkout' });

    await expect(checkout.confirmation).toBeVisible();
    await expect(checkout.confirmationStatus).toHaveText('captured');
    // An ID was issued (a UUID), without asserting its exact value.
    await expect(checkout.confirmationId).toHaveText(/^[0-9a-f-]{36}$/);
  },
);

test(
  'an invalid amount shows an inline error',
  { tag: ['@regression', risk.checkoutBroken, risk.badInput] },
  async ({ checkout }) => {
    await checkout.goto();
    await checkout.pay({ amountCents: '0' });

    // The error sits next to the field, and no payment was confirmed.
    await expect(checkout.amountError).toBeVisible();
    await expect(checkout.amountError).toContainText('amount_cents');
    await expect(checkout.confirmation).toHaveCount(0);
  },
);
