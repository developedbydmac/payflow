/**
 * The refund arithmetic, as a pure function so it can be unit-tested without a database.
 * The router calls it inside the locked transaction; the row lock and the CHECK constraint
 * still guard against races. This only decides what one refund does to one payment.
 */
export type RefundPlan =
  | { ok: true; amount: number; refundedTotal: number; status: 'partially_refunded' | 'refunded' }
  | { ok: false; remaining: number; amount: number };

export function planRefund(
  capturedCents: number,
  refundedCents: number,
  requestedCents?: number,
): RefundPlan {
  const remaining = capturedCents - refundedCents;
  const amount = requestedCents ?? remaining; // omitted means "refund the rest"
  if (amount > remaining) return { ok: false, remaining, amount };
  const refundedTotal = refundedCents + amount;
  const status = refundedTotal === capturedCents ? 'refunded' : 'partially_refunded';
  return { ok: true, amount, refundedTotal, status };
}
