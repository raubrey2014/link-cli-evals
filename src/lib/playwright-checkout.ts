// Fills a Stripe Payment Link form with card credentials and verifies form fill.
// Does NOT submit — just verifies the agent's card data can populate all fields.

import { chromium } from "playwright";
import type { CardCredentials } from "./agent-loop";

export interface CheckoutResult {
  success: boolean;
  fieldsFilledCount: number;
  error?: string;
}

export async function fillStripePaymentLink(
  url: string,
  card: CardCredentials
): Promise<CheckoutResult> {
  const browser = await chromium.launch();
  const page = await browser.newPage();

  try {
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30000 });
    await page.waitForTimeout(4000);

    let filled = 0;

    // Select card payment method if the accordion radio is present
    const cardRadio = page.locator('input#payment-method-accordion-item-title-card');
    if (await cardRadio.count() > 0) {
      await cardRadio.check();
      await page.waitForTimeout(500);
    }

    // Email
    const emailInput = page.locator('input#email');
    if (await emailInput.count() > 0) {
      await emailInput.fill("test@example.com");
      filled++;
    }

    // Card number (pressSequentially to trigger Stripe's JS formatting)
    await page.locator('input#cardNumber').pressSequentially(card.number.replace(/\s+/g, ""));
    filled++;

    // Expiry: MMYY
    const expStr = `${String(card.exp_month).padStart(2, "0")}${String(card.exp_year).slice(-2)}`;
    await page.locator('input#cardExpiry').pressSequentially(expStr);
    filled++;

    // CVC
    await page.locator('input#cardCvc').pressSequentially(card.cvc);
    filled++;

    // Cardholder name
    await page.locator('input#billingName').fill(card.billing_address.name);
    filled++;

    // Postal code
    await page.locator('input#billingPostalCode').fill(card.billing_address.postal_code);
    filled++;

    // Verify fields have content
    const cardNumValue = await page.locator('input#cardNumber').inputValue();
    const allFilled = cardNumValue.replace(/\s+/g, "").length >= 15;

    return { success: allFilled, fieldsFilledCount: filled };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    return { success: false, fieldsFilledCount: 0, error: message };
  } finally {
    await browser.close();
  }
}
