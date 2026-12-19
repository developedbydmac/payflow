import { describe, expect, it } from 'vitest';
import { planRefund } from '../../app/api/refund-math';

describe('planRefund', () => {
  it('refunds part of a captured payment', () => {
    expect(planRefund(1500, 0, 500)).toEqual({
      ok: true,
      amount: 500,
      refundedTotal: 500,
      status: 'partially_refunded',
    });
  });

  it('refunds exactly what is left and marks the payment refunded', () => {
    expect(planRefund(1500, 500, 1000)).toMatchObject({
      ok: true,
      refundedTotal: 1500,
      status: 'refunded',
    });
  });

  it('with no amount, refunds the remainder', () => {
    expect(planRefund(1500, 400)).toMatchObject({ ok: true, amount: 1100, status: 'refunded' });
  });

  it('refuses one cent more than is left', () => {
    expect(planRefund(1500, 500, 1001)).toEqual({ ok: false, remaining: 1000, amount: 1001 });
  });

  it('refuses any refund after a full refund', () => {
    expect(planRefund(1500, 1500, 1)).toMatchObject({ ok: false, remaining: 0 });
  });

  it('handles the maximum amount without rounding', () => {
    expect(planRefund(1_000_000, 999_999)).toMatchObject({
      ok: true,
      amount: 1,
      status: 'refunded',
    });
  });
});
