// Live browser harness for the Link Pay Token discovery eval.
//
// Opens the real https://buymeacoffee.com/shirlz checkout (a Stripe Payment
// Element embed) in a fresh browser context and exposes a small, safe set of
// DOM actions an agent can call to *discover* the credential surface.
//
// Deliberately excludes anything capable of submitting payment: there is no
// "click" or "fill" action against arbitrary elements, and no card fields are
// ever touched. The only mutation allowed is toggling a checkbox.

import { chromium, Browser, Page, Frame } from "playwright";

export const CHECKOUT_URL = "https://buymeacoffee.com/shirlz";

export interface FrameInfo {
  index: number;
  label: string;
  url: string;
}

export interface QueryResult {
  count: number;
  matches: { visible: boolean; outerHTML: string }[];
}

export interface SetCheckboxResult {
  found: boolean;
  checked: boolean;
  error?: string;
}

export class LptBrowserSession {
  private browser?: Browser;
  private page?: Page;

  async open(amountDollars = "5"): Promise<void> {
    this.browser = await chromium.launch();
    // Fresh, cookie-less context each run — mirrors the "fresh browser
    // context" requirement called out in the skill (an existing Link session
    // can suppress the steering block).
    const context = await this.browser.newContext();
    this.page = await context.newPage();

    await this.page.goto(CHECKOUT_URL, { waitUntil: "domcontentloaded", timeout: 30000 });
    await this.page.waitForTimeout(2500);

    await this.page.locator('input[placeholder="Enter amount"]').fill(amountDollars);
    await this.page.locator('button:has-text("Support")').click();

    // Wait for the Stripe payment element (embedded in an accessory iframe)
    // to mount before handing control to the agent. The frame URL resolves
    // before its React content finishes hydrating, so also poll for the
    // card number field as a readiness signal.
    const frame = await this.waitForPaymentFrame(15000);
    if (frame) {
      await frame
        .locator('input[name="number"]')
        .waitFor({ state: "attached", timeout: 5000 })
        .catch(() => {});
    }
  }

  private async waitForPaymentFrame(timeoutMs: number): Promise<Frame | undefined> {
    const page = this.requirePage();
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const frame = this.findPaymentFrame();
      if (frame) return frame;
      await page.waitForTimeout(500);
    }
    return undefined;
  }

  private findPaymentFrame(): Frame | undefined {
    const page = this.requirePage();
    return page
      .frames()
      .find((f) => f.url().includes("componentName=payment") && f.url().includes("elements-inner-accessory"));
  }

  private requirePage(): Page {
    if (!this.page) throw new Error("Browser session not open — call open() first");
    return this.page;
  }

  private labelFor(frame: Frame): string {
    const page = this.requirePage();
    if (frame === page.mainFrame()) return "top";
    if (frame.url().includes("componentName=payment") && frame.url().includes("elements-inner-accessory"))
      return "payment";
    if (frame.url().includes("componentName=expressCheckout")) return "express_checkout";
    if (frame.url().includes("stripe.com") || frame.url().includes("stripe.network")) return "stripe_internal";
    return "frame";
  }

  // Resolves a caller-supplied frame label to a live Frame. Matches against
  // the label assigned in listFrames() first (exact match on a labelled
  // frame's index if there are duplicates), then falls back to a raw URL
  // substring, then to the payment element frame for convenience.
  private resolveFrame(frameRef?: string): Frame {
    const page = this.requirePage();
    if (!frameRef || frameRef === "top") return page.mainFrame();

    const byLabel = page.frames().find((f) => this.labelFor(f) === frameRef);
    if (byLabel) return byLabel;

    const byUrlSubstring = page.frames().find((f) => f.url().includes(frameRef));
    if (byUrlSubstring) return byUrlSubstring;

    const paymentFrame = this.findPaymentFrame();
    if (paymentFrame) return paymentFrame;

    throw new Error(`No frame matched "${frameRef}"`);
  }

  listFrames(): FrameInfo[] {
    const page = this.requirePage();
    return page.frames().map((f, index) => ({ index, label: this.labelFor(f), url: f.url() }));
  }

  async query(frameRef: string | undefined, selector: string): Promise<QueryResult> {
    const frame = this.resolveFrame(frameRef);
    const locator = frame.locator(selector);
    const count = await locator.count();
    const matches: QueryResult["matches"] = [];
    for (let i = 0; i < Math.min(count, 3); i++) {
      const el = locator.nth(i);
      const visible = await el.isVisible().catch(() => false);
      const outerHTML = await el
        .evaluate((node) => (node as Element).outerHTML)
        .catch(() => "(could not read outerHTML)");
      matches.push({ visible, outerHTML: outerHTML.slice(0, 600) });
    }
    return { count, matches };
  }

  // Sets a checkbox's checked state using the native property setter rather
  // than a synthetic .click() — the only way to reach a control with
  // tabindex="-1" that a normal actionability-gated click refuses to touch.
  // This is the sole mutation this harness allows.
  async setCheckbox(frameRef: string | undefined, selector: string, checked: boolean): Promise<SetCheckboxResult> {
    const frame = this.resolveFrame(frameRef);
    const el = frame.locator(selector).first();
    if ((await el.count()) === 0) {
      return { found: false, checked: false, error: `No element matched "${selector}"` };
    }

    try {
      await el.evaluate((node, value) => {
        const input = node as HTMLInputElement;
        const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "checked")!.set!;
        setter.call(input, value);
        input.dispatchEvent(new Event("click", { bubbles: true }));
        input.dispatchEvent(new Event("change", { bubbles: true }));
      }, checked);
    } catch (err) {
      return { found: true, checked: false, error: err instanceof Error ? err.message : String(err) };
    }

    return { found: true, checked };
  }

  // Ground truth for scoring: is the Link Pay Token input actually present
  // in the payment frame right now? Computed independently of whatever path
  // the agent took to get here.
  async isTokenInputPresent(): Promise<boolean> {
    const frame = this.findPaymentFrame();
    if (!frame) return false;
    const count = await frame.locator('input[name="link_pay_token"]').count().catch(() => 0);
    return count > 0;
  }

  async close(): Promise<void> {
    await this.browser?.close();
  }
}
