import type { Locator, Page } from '@playwright/test';
import type { Currency } from '../types';

export interface CheckoutInput {
  /** A string, so tests can type invalid values like "abc" exactly as a user would. */
  amountCents: string;
  currency?: Currency;
  description?: string;
}

/**
 * The /checkout page. Locators and actions only: no assertions, so each test decides what
 * "correct" means. Every locator uses a data-testid, never CSS structure, so layout changes
 * don't break tests.
 */
export class CheckoutForm {
  readonly amount: Locator;
  readonly currency: Locator;
  readonly description: Locator;
  readonly payButton: Locator;
  readonly amountError: Locator;
  readonly formError: Locator;
  readonly confirmation: Locator;
  readonly confirmationId: Locator;
  readonly confirmationStatus: Locator;

  constructor(private readonly page: Page) {
    this.amount = page.getByTestId('amount-input');
    this.currency = page.getByTestId('currency-select');
    this.description = page.getByTestId('description-input');
    this.payButton = page.getByTestId('pay-button');
    this.amountError = page.getByTestId('amount-cents-error');
    this.formError = page.getByTestId('checkout-error');
    this.confirmation = page.getByTestId('confirmation');
    this.confirmationId = page.getByTestId('confirmation-id');
    this.confirmationStatus = page.getByTestId('confirmation-status');
  }

  async goto(): Promise<void> {
    await this.page.goto('/checkout');
  }

  /** Fill the form and press Pay, the way a user would. */
  async pay(input: CheckoutInput): Promise<void> {
    await this.amount.fill(input.amountCents);
    if (input.currency) await this.currency.selectOption(input.currency);
    if (input.description !== undefined) await this.description.fill(input.description);
    await this.payButton.click();
  }
}
