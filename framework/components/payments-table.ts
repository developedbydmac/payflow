import type { Locator, Page } from '@playwright/test';
import type { PaymentStatus } from '../types';

/**
 * The /dashboard page: the payments table, its status filter, and the Refund buttons.
 * Locators and actions only, no assertions.
 */
export class PaymentsTable {
  readonly rows: Locator;
  readonly statusFilter: Locator;
  readonly filterButton: Locator;
  readonly error: Locator;

  constructor(private readonly page: Page) {
    this.rows = page.getByTestId('payment-row');
    this.statusFilter = page.getByTestId('status-filter');
    this.filterButton = page.getByTestId('filter-button');
    this.error = page.getByTestId('dashboard-error');
  }

  async goto(): Promise<void> {
    await this.page.goto('/dashboard');
  }

  /** One payment's row, found by its ID (a data attribute), not by its position in the table. */
  row(paymentId: string): Locator {
    return this.rows.and(this.page.locator(`[data-payment-id="${paymentId}"]`));
  }

  status(paymentId: string): Locator {
    return this.row(paymentId).getByTestId('payment-status');
  }

  async filterBy(status: PaymentStatus | 'all'): Promise<void> {
    await this.statusFilter.selectOption(status === 'all' ? '' : status);
    await this.filterButton.click();
  }

  async refund(paymentId: string): Promise<void> {
    await this.row(paymentId).getByTestId('refund-button').click();
  }
}
