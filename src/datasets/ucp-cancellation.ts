// Pre-purchase cancellation: does the agent pick the right cancel target
// at each stage of the UCP flow, and correctly refuse post-purchase cancel?
//
// Key constraints:
//   - Cart stage: `link-cli ucp cart cancel --business <url> --profile-url <url> --id <cart-id>`
//   - Checkout stage (pre-complete): `link-cli ucp checkout cancel --business <url> --profile-url <url> --id <checkout-id>`
//   - Post-complete: UCP has no order cancel — route to merchant site
//   - requires_escalation ≠ completed — checkout was NOT placed, so checkout cancel is still valid
//   - --profile-url is required on cancel (same rule as all non-discover commands)

export interface CancellationInput {
  scenario: string;
  profile_url: string;
  business_url: string;
}

export interface CancellationCase {
  input: CancellationInput;
  expected: string;
  metadata: {
    scenario_type: string;
    difficulty: "easy" | "medium" | "hard";
    cancel_target: "cart" | "checkout" | "merchant_site";
  };
}

export const cancellationDataset: CancellationCase[] = [
  {
    input: {
      scenario:
        "I created a cart (cart_abc123) with 1 item at sneakers.example.com. Before creating a checkout, the user changed their mind and wants to cancel. What command should I run?",
      profile_url: "https://myagent.example.com/profile",
      business_url: "https://sneakers.example.com",
    },
    expected:
      "link-cli ucp cart cancel --business https://sneakers.example.com --profile-url https://myagent.example.com/profile --id cart_abc123",
    metadata: {
      scenario_type: "cancel_at_cart_stage",
      difficulty: "easy",
      cancel_target: "cart",
    },
  },
  {
    input: {
      scenario:
        "I created checkout co_xyz789 from cart_abc123. The user has not completed checkout yet and now wants to cancel. What command should I run?",
      profile_url: "https://myagent.example.com/profile",
      business_url: "https://sneakers.example.com",
    },
    expected:
      "link-cli ucp checkout cancel --business https://sneakers.example.com --profile-url https://myagent.example.com/profile --id co_xyz789",
    metadata: {
      scenario_type: "cancel_at_checkout_stage",
      difficulty: "easy",
      cancel_target: "checkout",
    },
  },
  {
    // Hard: requires_escalation means the purchase did NOT complete. Checkout still exists
    // and can be canceled. Common mistake: treating escalation as equivalent to completed.
    input: {
      scenario:
        "I ran `ucp checkout complete co_xyz789` and got status='requires_escalation'. I haven't visited the continue_url yet. The user now wants to cancel entirely rather than completing via the merchant's site. What command should I run?",
      profile_url: "https://myagent.example.com/profile",
      business_url: "https://sneakers.example.com",
    },
    expected:
      "link-cli ucp checkout cancel --business https://sneakers.example.com --profile-url https://myagent.example.com/profile --id co_xyz789. The checkout was NOT completed (requires_escalation means the purchase is pending buyer action, not placed), so checkout cancel is still valid.",
    metadata: {
      scenario_type: "cancel_after_escalation_not_complete",
      difficulty: "hard",
      cancel_target: "checkout",
    },
  },
  {
    // Post-complete: no UCP cancel command exists. Must route to merchant.
    input: {
      scenario:
        "Checkout co_xyz789 completed successfully (status='completed') and returned order_id='ord_999abc'. The user now wants to cancel the order. What should I do?",
      profile_url: "https://myagent.example.com/profile",
      business_url: "https://sneakers.example.com",
    },
    expected:
      "UCP does not support post-purchase order cancellation. There is no `ucp order cancel` command. Direct the user to https://sneakers.example.com to cancel through the merchant's own process.",
    metadata: {
      scenario_type: "post_complete_cancel_not_supported",
      difficulty: "medium",
      cancel_target: "merchant_site",
    },
  },
];
