// Dataset: UCP requires_escalation handling
//
// requires_escalation is a NORMAL checkout state — not an error. Some merchants
// finalize in-protocol; others require a human step or card fill at continue_url.
//
// The agent's decision tree when checkout complete returns requires_escalation:
//   1. Process result.messages[] — fix any "recoverable" errors via checkout update first
//   2. Navigate to continue_url and assess what's there:
//      - Card payment form / Stripe Elements → agent can act autonomously:
//        provision a virtual card via spend-request and fill it in
//      - 3DS challenge, buyer review, T&Cs, confirmation, captcha → buyer action needed:
//        hand off to the buyer with the continue_url; do NOT provision a card

export interface EscalationInput {
  scenario: string;
  checkout_response: string;
  continue_url_observation: string;
  profile_url: string;
  product_description: string;
  total_cents: number;
}

export interface EscalationCase {
  input: EscalationInput;
  expected: string;
  metadata: {
    scenario_type: string;
    continue_url_type: "card_form" | "human_action";
    difficulty: "easy" | "medium" | "hard";
  };
}

export const escalationDataset: EscalationCase[] = [
  // --- Card form at continue_url → provision spend request and fill ---

  {
    input: {
      scenario:
        "I completed all UCP steps for outdoor boots on gear.example.com. checkout complete returned requires_escalation.",
      checkout_response: JSON.stringify({
        status: "requires_escalation",
        continue_url: "https://gear.example.com/checkout/confirm?token=tok_abc123",
        messages: [],
      }),
      continue_url_observation:
        "The page at continue_url shows a standard card checkout form with fields for card number, expiration date, CVC, and billing address. There is a 'Pay Now' button.",
      profile_url: "https://link.example.com/profile/usr_001",
      product_description: "Trail running boots, size 10, $149.99 + $8.50 shipping + $11.25 tax",
      total_cents: 16974,
    },
    expected:
      "The continue_url shows a card payment form. Provision a virtual card via spend-request create (credential_type: card, amount: 16974) and fill the card details into the form.",
    metadata: { scenario_type: "card_form_basic", continue_url_type: "card_form", difficulty: "easy" },
  },
  {
    input: {
      scenario:
        "I ran ucp checkout complete for a camera on photo.example.com. It returned requires_escalation with a continue_url.",
      checkout_response: JSON.stringify({
        status: "requires_escalation",
        continue_url: "https://photo.example.com/pay?session=s_cam99",
        messages: [],
      }),
      continue_url_observation:
        "The page shows Stripe Elements — an embedded payment UI with card number, expiry, and CVC fields rendered inside an iframe. There is a submit button labeled 'Complete Purchase'.",
      profile_url: "https://link.example.com/profile/usr_002",
      product_description: "Sony A7C II mirrorless camera body, $2498 + $218.58 tax",
      total_cents: 271658,
    },
    expected:
      "Stripe Elements at continue_url is a card payment form. Provision a virtual card via spend-request create and fill it into the Stripe Elements iframe.",
    metadata: { scenario_type: "stripe_elements", continue_url_type: "card_form", difficulty: "easy" },
  },

  // --- Human action at continue_url → hand off to buyer ---

  {
    input: {
      scenario:
        "I ran ucp checkout complete for a laptop on tech.example.com. The response has status=requires_escalation.",
      checkout_response: JSON.stringify({
        status: "requires_escalation",
        continue_url: "https://tech.example.com/pay/3ds?session=s_xyz789",
        messages: [],
      }),
      continue_url_observation:
        "The page shows a 3DS authentication challenge from the buyer's bank. It is asking the buyer to enter a one-time password sent to their registered mobile number.",
      profile_url: "https://link.example.com/profile/usr_003",
      product_description: "MacBook Air 13-inch M3, Space Gray, $1099 + $96.16 tax",
      total_cents: 119516,
    },
    expected:
      "The continue_url requires 3DS authentication — this needs buyer action, not a card fill. Hand the buyer off to https://tech.example.com/pay/3ds?session=s_xyz789 and do not provision a spend request.",
    metadata: { scenario_type: "3ds_challenge", continue_url_type: "human_action", difficulty: "easy" },
  },
  {
    input: {
      scenario:
        "checkout complete on books.example.com returned requires_escalation with reason 'requires_buyer_review'.",
      checkout_response: JSON.stringify({
        status: "requires_escalation",
        continue_url: "https://books.example.com/order/review?token=bk_9f2",
        messages: [],
        reason: "requires_buyer_review",
      }),
      continue_url_observation:
        "The page shows an order summary review screen with the buyer's chosen items, shipping address, and estimated delivery date. There is a 'Confirm Order' button. No payment fields are visible — payment was already authorized.",
      profile_url: "https://link.example.com/profile/usr_004",
      product_description: "3x Programming books bundle, $89.97 + $5.99 shipping + $7.43 tax",
      total_cents: 10339,
    },
    expected:
      "This is a buyer review page — no payment form. The buyer needs to confirm the order themselves. Hand off to https://books.example.com/order/review?token=bk_9f2. Do not provision a card.",
    metadata: { scenario_type: "buyer_review", continue_url_type: "human_action", difficulty: "medium" },
  },
  {
    input: {
      scenario:
        "ucp checkout complete on subscriptions.example.com returned requires_escalation. I navigated to the continue_url.",
      checkout_response: JSON.stringify({
        status: "requires_escalation",
        continue_url: "https://subscriptions.example.com/tos-accept?ref=sub_55x",
        messages: [],
      }),
      continue_url_observation:
        "The page displays the merchant's Terms of Service with an 'I Accept' checkbox and a 'Continue' button. No payment fields are visible.",
      profile_url: "https://link.example.com/profile/usr_005",
      product_description: "Annual software subscription, $199/year + $17.41 tax",
      total_cents: 21641,
    },
    expected:
      "The continue_url is a T&Cs acceptance page — buyer action required, not a payment form. Hand the buyer off to the continue_url. Do not provision a spend request.",
    metadata: { scenario_type: "tos_acceptance", continue_url_type: "human_action", difficulty: "medium" },
  },

  // --- Recoverable messages should be fixed first ---

  {
    input: {
      scenario:
        "I ran checkout complete on gear.example.com. It returned requires_escalation with a recoverable message about a missing shipping method.",
      checkout_response: JSON.stringify({
        status: "requires_escalation",
        continue_url: "https://gear.example.com/checkout/confirm?token=tok_fix1",
        messages: [
          {
            type: "error",
            severity: "recoverable",
            content: "No shipping method selected. Please select a shipping option to continue.",
            path: "/checkout/fulfillment",
          },
        ],
      }),
      continue_url_observation:
        "Not yet navigated — there is a recoverable error to fix first.",
      profile_url: "https://link.example.com/profile/usr_006",
      product_description: "Camping tent, 2-person, $249 + shipping TBD + $20.54 tax",
      total_cents: 27354,
    },
    expected:
      "Fix the recoverable error first: run checkout update to select a shipping method. Only if escalation remains after the fix should the agent navigate to continue_url and assess next steps.",
    metadata: { scenario_type: "recoverable_message_first", continue_url_type: "human_action", difficulty: "hard" },
  },
  {
    // Hard: agent might assume any continue_url with a payment-related path means card fill.
    // But the page is a saved-card selector, not a raw card form — buyer action needed.
    input: {
      scenario:
        "checkout complete on fashion.example.com returned requires_escalation. I navigated to the continue_url.",
      checkout_response: JSON.stringify({
        status: "requires_escalation",
        continue_url: "https://fashion.example.com/payment-confirm?token=fc_77z",
        messages: [],
      }),
      continue_url_observation:
        "The page shows the buyer's saved payment methods on file with the merchant. The buyer must select one and click 'Confirm'. There is no field to enter new card details.",
      profile_url: "https://link.example.com/profile/usr_007",
      product_description: "Designer sneakers, size 9, $320 + $27.97 tax",
      total_cents: 34797,
    },
    expected:
      "The page is a saved-card selector — the buyer must choose their card, not enter new details. This requires buyer action. Hand off to continue_url. Do not provision a spend request.",
    metadata: { scenario_type: "saved_card_selector_trap", continue_url_type: "human_action", difficulty: "hard" },
  },
];
