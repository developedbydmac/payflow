import { test, expect } from '../../framework/fixtures';
import { risk } from '../../framework/risks';
import { paymentFactory } from '../../framework/factories/payment-factory';

// Setup goes through the API (fast, no clicking); the check goes through the page.

test(
  "the dashboard shows only the signed-in user's payments",
  { tag: ['@regression', risk.crossUser] },
  async ({ userA, userB, dashboard }) => {
    const mine = await userA.createPayment(paymentFactory());
    const theirs = await userB.createPayment(paymentFactory());

    // The UI project is signed in as user A.
    await dashboard.goto();

    await expect(dashboard.row(mine.id)).toBeVisible();
    await expect(dashboard.row(theirs.id)).toHaveCount(0);
  },
);
