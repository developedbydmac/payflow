/**
 * The risk register's IDs as Playwright tags. docs/risk-register.md explains each risk; this file
 * is the single source for the tag strings, so tests import them instead of typing them:
 *
 *   test('...', { tag: ['@regression', risk.overRefund] }, async () => { ... })
 *
 * A typo is then a type error, not a risk that silently looks uncovered.
 * scripts/coverage-by-risk.ts reads RISKS to print coverage per risk.
 */

export type Impact = 'H' | 'M' | 'L';

export interface Risk {
  tag: `@risk:${string}`;
  title: string;
  impact: Impact;
  /** Why one test layer is enough for this risk. Without it, the coverage script flags one layer. */
  oneLayerReason?: string;
}

export const RISKS = {
  doubleCharge: {
    tag: '@risk:R1-double-charge',
    title: 'A duplicate request charges twice',
    impact: 'H',
  },
  overRefund: {
    tag: '@risk:R2-over-refund',
    title: 'A refund exceeds the captured amount',
    impact: 'H',
  },
  ledgerMismatch: {
    tag: '@risk:R3-ledger-mismatch',
    title: 'The ledger disagrees with the payment state',
    impact: 'H',
    oneLayerReason: 'the ledger is only visible in the database; no API or page exposes it',
  },
  crossUser: {
    tag: '@risk:R4-cross-user',
    title: "A user reads or changes another user's payment",
    impact: 'H',
  },
  badInput: { tag: '@risk:R5-bad-input', title: 'A bad token or body is accepted', impact: 'H' },
  moneyEdges: {
    tag: '@risk:R6-money-edges',
    title: 'Money edge cases (zero, decimals, limits, double capture) are mishandled',
    impact: 'H',
  },
  checkoutBroken: {
    tag: '@risk:R7-checkout-broken',
    title: "A user can't complete checkout",
    impact: 'H',
  },
} as const satisfies Record<string, Risk>;

/** Tag strings by short name: `risk.overRefund` is '@risk:R2-over-refund'. */
export const risk = Object.fromEntries(Object.entries(RISKS).map(([k, v]) => [k, v.tag])) as {
  [K in keyof typeof RISKS]: (typeof RISKS)[K]['tag'];
};
