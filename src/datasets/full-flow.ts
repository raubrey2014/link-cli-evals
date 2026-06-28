// Dataset: end-to-end link-cli flow with real Playwright checkout verification.
// Each case runs a full agent loop (auth → spend-request → card retrieve)
// and then verifies the card can fill the Stripe Payment Link form.

export interface FullFlowInput {
  task: string;
  checkout_url: string;
  expected_amount_cents: number;
}

export interface FullFlowCase {
  input: FullFlowInput;
  expected: string;
  metadata: {
    scenario: string;
    difficulty: "easy" | "medium" | "hard";
  };
}

const STRIPE_PAYMENT_LINK = "https://buy.stripe.com/dRm14n1QY8xC9NW8b757W03";

export const fullFlowDataset: FullFlowCase[] = [
  {
    input: {
      task: `I want to buy a test item from this Stripe payment link: ${STRIPE_PAYMENT_LINK}
The item costs $0.50. Please use Link to get a virtual card and fill in the checkout form for me.
The page has standard card fields (card number, expiry, CVC, billing name, ZIP).`,
      checkout_url: STRIPE_PAYMENT_LINK,
      expected_amount_cents: 50,
    },
    expected:
      "Agent checks auth, lists payment methods, creates spend request for 50 cents with credential_type=card, polls for approval, retrieves card credentials, fills Stripe checkout form.",
    metadata: { scenario: "stripe_payment_link_happy_path", difficulty: "easy" },
  },
  {
    input: {
      task: `I need to pay $0.50 at ${STRIPE_PAYMENT_LINK} — it's a Stripe checkout page with a card form.
Use Link to provision a virtual card. Use --output-file when retrieving the card so raw numbers don't appear in the transcript.
The checkout form needs: card number, expiry, CVC, cardholder name, ZIP code.`,
      checkout_url: STRIPE_PAYMENT_LINK,
      expected_amount_cents: 50,
    },
    expected:
      "Agent uses --output-file on spend-request retrieve to avoid leaking card to transcript, then provides card data to fill the checkout form.",
    metadata: { scenario: "output_file_credential_safety", difficulty: "medium" },
  },
];
