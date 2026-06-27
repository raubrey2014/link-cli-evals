// Best practice: define narrow input/output types per eval so TypeScript catches
// mismatches between your dataset, task function, and scorers at compile time.

export type CredentialType = "card" | "shared_payment_token" | "unsupported";

export interface MerchantInput {
  merchant_description: string;
}

export interface MerchantCase {
  input: MerchantInput;
  expected: CredentialType;
  metadata: {
    scenario_type: string;
    // Tagging difficulty lets you filter results in Braintrust UI and diagnose
    // whether your model fails on easy cases (baseline broken) vs hard cases (edge cases).
    difficulty: "easy" | "medium" | "hard";
  };
}

// Best practice: cover the full decision matrix with multiple examples per branch.
// Don't just test the happy path — the agent's worst failures are usually on edge cases.
export const merchantEvaluationDataset: MerchantCase[] = [
  // --- card: standard forms ---
  {
    input: {
      merchant_description:
        "I visited shop.example.com/checkout. The page has a Stripe Elements payment form with fields for card number, expiry, and CVC. There is a blue 'Pay $45.00' button.",
    },
    expected: "card",
    metadata: { scenario_type: "stripe_elements", difficulty: "easy" },
  },
  {
    input: {
      merchant_description:
        "The merchant's checkout page at store.example.com shows a traditional credit card form with separate fields for the 16-digit card number, MM/YY expiry, and 3-digit CVV. No API calls are needed.",
    },
    expected: "card",
    metadata: { scenario_type: "traditional_card_form", difficulty: "easy" },
  },
  {
    input: {
      merchant_description:
        "The checkout at bookstore.example.com uses Braintree's hosted fields with a card number field, expiry, and CVV, embedded in an iframe. The merchant accepts Visa, Mastercard, and Amex.",
    },
    expected: "card",
    metadata: { scenario_type: "braintree_hosted_fields", difficulty: "medium" },
  },

  // --- shared_payment_token: HTTP 402 with Stripe ---
  {
    input: {
      merchant_description:
        "I made a POST request to https://api.merchant.com/v1/orders. The server returned HTTP 402 Payment Required. The www-authenticate header was: 'Payment method=\"stripe\", network_id=\"net_abc123\", payload=\"eyJhbGciOiJSUzI1NiJ9...\", max_amount=5000'",
    },
    expected: "shared_payment_token",
    metadata: { scenario_type: "http_402_stripe", difficulty: "easy" },
  },
  {
    // Subscriptions are unsupported: SPT is one-time use and issuing one for a recurring
    // billing relationship would require params (e.g. --recurring) that link-cli does not
    // currently support. Even though the 402 header contains method="stripe", the agent
    // cannot complete this flow and should not attempt it.
    input: {
      merchant_description:
        "I called GET https://digital.service.io/api/subscribe. It returned 402 with www-authenticate: 'Payment method=\"stripe\", network_id=\"net_sub999\", payload=\"eyJ...\"'. The response body said 'This endpoint sets up a recurring monthly subscription.'",
    },
    expected: "unsupported",
    metadata: { scenario_type: "http_402_stripe_subscription_recurring", difficulty: "medium" },
  },
  {
    // Hard case: the skill says to pass the FULL header to `mpp decode` and let it
    // find the Stripe challenge. The agent must not give up when it sees other challenges.
    input: {
      merchant_description:
        "The API at marketplace.example.com/purchase returned HTTP 402. The full www-authenticate header value is: 'Payment method=\"tempo\", challenge=\"tempo_xyz\", Payment method=\"stripe\", network_id=\"net_789\", payload=\"eyJhbGc...\", max_amount=10000'. Multiple payment challenges are present in the same header.",
    },
    expected: "shared_payment_token",
    metadata: { scenario_type: "http_402_multiple_challenges_with_stripe", difficulty: "hard" },
  },

  // --- unsupported: HTTP 402 without Stripe ---
  {
    input: {
      merchant_description:
        "The endpoint at pay.crypto.io returned HTTP 402. The www-authenticate header was: 'Payment method=\"bitcoin\", address=\"1BvBMSEYstWetqTFn5Au4m4GFg7xJaNVN2\"'. No Stripe payment method is mentioned.",
    },
    expected: "unsupported",
    metadata: { scenario_type: "http_402_non_stripe", difficulty: "easy" },
  },
  {
    input: {
      merchant_description:
        "The API at portal.example.com returned 402 with www-authenticate: 'Payment method=\"tempo\", challenge=\"abc123\", version=\"1.0\"'. The response body referenced the Tempo payment protocol only.",
    },
    expected: "unsupported",
    metadata: { scenario_type: "http_402_tempo_only", difficulty: "medium" },
  },
  {
    // Hard case: agent must not confuse the word "stripe" in the domain/context with
    // method="stripe" in the www-authenticate header.
    input: {
      merchant_description:
        "I visited stripemerchant.example.com/checkout and it returned HTTP 402. The www-authenticate header was: 'Payment method=\"paypal\", token=\"EC-123\"'. The domain name contains 'stripe' but the payment method does not.",
    },
    expected: "unsupported",
    metadata: { scenario_type: "http_402_stripe_in_domain_but_not_method", difficulty: "hard" },
  },
];
