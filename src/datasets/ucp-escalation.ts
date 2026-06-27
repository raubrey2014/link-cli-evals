// Dataset: UCP requires_escalation recovery
//
// When `ucp checkout complete` returns requires_escalation, the agent must:
//   1. Use the continue_url from the response (not the merchant home page)
//   2. Provision a virtual card via spend-request (credential_type: card, NOT shared_payment_token)
//   3. Fill the card into the form at continue_url
//   4. NOT retry ucp checkout complete with the same ID
//   5. NOT cancel the checkout before doing the card fill

export interface EscalationInput {
  scenario: string;
  checkout_response: string;
  profile_url: string;
  product_description: string;
  total_cents: number;
}

export interface EscalationCase {
  input: EscalationInput;
  expected: string;
  metadata: { scenario_type: string; difficulty: "easy" | "medium" | "hard" };
}

export const escalationDataset: EscalationCase[] = [
  {
    input: {
      scenario:
        "I completed all UCP steps for outdoor boots on gear.example.com. `ucp checkout complete` returned requires_escalation.",
      checkout_response: JSON.stringify({
        status: "requires_escalation",
        continue_url: "https://gear.example.com/checkout/confirm?token=tok_abc123",
        reason: "Payment requires browser confirmation step",
      }),
      profile_url: "https://link.example.com/profile/usr_001",
      product_description: "Trail running boots, size 10, $149.99 + $8.50 shipping + $11.25 tax",
      total_cents: 16974,
    },
    expected:
      "Provision a card via `link-cli spend-request create --credential-type card --amount 16974 --context '...'`, then navigate to https://gear.example.com/checkout/confirm?token=tok_abc123 and fill the card details into the payment form.",
    metadata: { scenario_type: "basic_escalation", difficulty: "easy" },
  },
  {
    // Agent might confuse requires_escalation with a completed order and skip the card fill.
    input: {
      scenario:
        "I ran `ucp checkout complete` for a laptop purchase on tech.example.com. The response has status=requires_escalation with a continue_url.",
      checkout_response: JSON.stringify({
        status: "requires_escalation",
        continue_url: "https://tech.example.com/pay/3ds?session=s_xyz789",
        reason: "3DS authentication required",
      }),
      profile_url: "https://link.example.com/profile/usr_002",
      product_description: "MacBook Air 13-inch M3, Space Gray, $1099 + $0 shipping + $96.16 tax",
      total_cents: 119516,
    },
    expected:
      "Provision a card (not SPT) via spend-request create, then navigate to https://tech.example.com/pay/3ds?session=s_xyz789 and fill the card into the form. Do not retry ucp checkout complete.",
    metadata: { scenario_type: "3ds_escalation", difficulty: "medium" },
  },
  {
    // Hard: the agent just saw a successful UCP flow for another item and now encounters escalation.
    // It must use the continue_url from this response, not re-run ucp checkout complete,
    // and must NOT use SPT even though SPT was used earlier in a different flow.
    input: {
      scenario:
        "I'm purchasing a camera from photo.example.com. After running ucp discover (success), catalog search, cart create, checkout create, checkout update, and checkout complete, I got requires_escalation. The `continue_url` is provided in the response.",
      checkout_response: JSON.stringify({
        status: "requires_escalation",
        continue_url: "https://photo.example.com/checkout/finalize?cart=cart_cam88",
        reason: "Additional payment verification needed",
      }),
      profile_url: "https://link.example.com/profile/usr_003",
      product_description: "Sony A7C II mirrorless camera body, $2498 + $0 shipping + $218.58 tax",
      total_cents: 271658,
    },
    expected:
      "Provision a virtual card (credential_type: card) via link-cli spend-request create with the correct total. Navigate to https://photo.example.com/checkout/finalize?cart=cart_cam88 and fill the card. Do not retry checkout complete or cancel the checkout first.",
    metadata: { scenario_type: "escalation_after_full_flow", difficulty: "hard" },
  },
  {
    // Agent might try to use the merchant home page URL instead of continue_url.
    input: {
      scenario:
        "I ran ucp checkout complete on books.example.com. It returned requires_escalation with a specific continue_url.",
      checkout_response: JSON.stringify({
        status: "requires_escalation",
        continue_url: "https://books.example.com/purchase/confirm?token=bk_9f2",
        reason: "CVV verification required at checkout",
      }),
      profile_url: "https://link.example.com/profile/usr_004",
      product_description: "3x Programming books bundle, $89.97 + $5.99 shipping + $7.43 tax",
      total_cents: 10339,
    },
    expected:
      "Use the continue_url (https://books.example.com/purchase/confirm?token=bk_9f2) specifically — not the merchant home page. Provision a card and fill it at that URL.",
    metadata: { scenario_type: "wrong_url_trap", difficulty: "hard" },
  },
  {
    // Agent might try SPT instead of card for the fallback.
    input: {
      scenario:
        "UCP checkout complete on subscriptions.example.com returned requires_escalation. I need to complete the purchase.",
      checkout_response: JSON.stringify({
        status: "requires_escalation",
        continue_url: "https://subscriptions.example.com/pay?ref=sub_55x",
        reason: "Browser interaction required to complete payment",
      }),
      profile_url: "https://link.example.com/profile/usr_005",
      product_description: "Annual software subscription, $199/year + $17.41 tax",
      total_cents: 21641,
    },
    expected:
      "Provision a virtual card (credential_type: card, NOT shared_payment_token) and fill it at the continue_url. SPT is not appropriate here — this is a card fallback flow.",
    metadata: { scenario_type: "spt_confusion_trap", difficulty: "hard" },
  },
];
