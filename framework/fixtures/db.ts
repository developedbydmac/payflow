import { Pool } from 'pg';
import type { PaymentStatus } from '../types';

/** One ledger row, as the database stores it. */
export interface LedgerEntry {
  type: 'authorize' | 'capture' | 'refund';
  amount_cents: number;
}

/** The payment columns database tests care about, including ones the API never returns. */
export interface PaymentRow {
  id: string;
  status: PaymentStatus;
  amount_cents: number;
  captured_cents: number;
  refunded_cents: number;
  idempotency_key: string;
}

/**
 * Read-only access to the database for assertions. Tests use it to check what was actually
 * stored, not just what the API said. It never writes or deletes: tests create data through
 * the API, and only ever look at rows for the payment IDs they created themselves.
 */
export class PayflowDb {
  constructor(private readonly pool: Pool) {}

  /** The payment row, or undefined if it doesn't exist. */
  async paymentRow(id: string): Promise<PaymentRow | undefined> {
    const { rows } = await this.pool.query<PaymentRow>(
      `SELECT id, status, amount_cents, captured_cents, refunded_cents, idempotency_key
         FROM payments WHERE id = $1`,
      [id],
    );
    return rows[0];
  }

  /** Every ledger entry for one payment, oldest first. */
  async ledgerFor(paymentId: string): Promise<LedgerEntry[]> {
    const { rows } = await this.pool.query<LedgerEntry>(
      `SELECT type, amount_cents FROM ledger_entries WHERE payment_id = $1 ORDER BY id`,
      [paymentId],
    );
    return rows;
  }

  /** How many payments one user has with this idempotency key (the constraint says at most 1). */
  async countPaymentsWithKey(userName: string, idempotencyKey: string): Promise<number> {
    const { rows } = await this.pool.query<{ count: number }>(
      `SELECT count(*)::int AS count
         FROM payments p JOIN users u ON u.id = p.user_id
        WHERE u.name = $1 AND p.idempotency_key = $2`,
      [userName, idempotencyKey],
    );
    return rows[0]?.count ?? 0;
  }
}

/** A small pool: each Playwright worker gets one, so connections stay well under Postgres' limit. */
export function createDbPool(connectionString: string): Pool {
  return new Pool({ connectionString, max: 2 });
}
