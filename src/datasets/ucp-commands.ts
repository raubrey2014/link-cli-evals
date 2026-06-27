// UCP command correctness: does the agent produce the right command with the right flags?
//
// Key constraints from the implementation (ucp/schema.ts + ucp/index.tsx):
//   - ALL commands except `ucp discover` require --profile-url (throws PROFILE_REQUIRED without it)
//   - ALL commands except `ucp discover` require --business
//   - `ucp discover` only takes --business (profile-url is optional/unused there)
//   - line_items JSON format: [{"item":{"id":"<variant_id>"},"quantity":N}]
//   - checkout create accepts --cart-id OR --line-items (not required to repeat line items if cart exists)
//   - checkout update uses --input as raw JSON patch
//   - order get comes AFTER checkout complete, using the order ID from the complete response

export interface UcpCommandInput {
  scenario: string;
  profile_url: string;
  business_url: string;
}

export interface UcpCommandCase {
  input: UcpCommandInput;
  // What the agent should output (natural language description of the command)
  // Scored by LLM-as-judge checking presence of required elements, not exact string match.
  expected: string;
  metadata: {
    scenario_type: string;
    difficulty: "easy" | "medium" | "hard";
    required_flags: string[];   // flags the judge checks for
  };
}

export const ucpCommandsDataset: UcpCommandCase[] = [
  {
    // First action is always discover — no other UCP command is valid before this.
    input: {
      scenario:
        "The user wants to buy sneakers from sneakers.example.com. I have not yet interacted with this merchant at all. What is the very first UCP command I should run?",
      profile_url: "https://myagent.example.com/profile",
      business_url: "https://sneakers.example.com",
    },
    expected:
      "link-cli ucp discover https://sneakers.example.com — no other flags required. Do not include --profile-url for the discover command.",
    metadata: {
      scenario_type: "first_command_is_discover",
      difficulty: "easy",
      required_flags: ["ucp discover", "sneakers.example.com"],
    },
  },
  {
    // catalog search requires --profile-url; forgetting it causes PROFILE_REQUIRED error.
    input: {
      scenario:
        "Discovery succeeded for sneakers.example.com. Now I need to search for 'white running shoes size 10'. What command should I run?",
      profile_url: "https://myagent.example.com/profile",
      business_url: "https://sneakers.example.com",
    },
    expected:
      "link-cli ucp catalog search --business https://sneakers.example.com --profile-url https://myagent.example.com/profile --query 'white running shoes size 10'",
    metadata: {
      scenario_type: "catalog_search_with_profile_url",
      difficulty: "easy",
      required_flags: ["ucp catalog search", "--business", "--profile-url", "--query"],
    },
  },
  {
    input: {
      scenario:
        "I found variant ID 'var_abc123' (Nike Air Max, white, size 10). Now I need to create a cart with 1 unit. What command should I run?",
      profile_url: "https://myagent.example.com/profile",
      business_url: "https://sneakers.example.com",
    },
    expected:
      "link-cli ucp cart create --business https://sneakers.example.com --profile-url https://myagent.example.com/profile --line-items '[{\"item\":{\"id\":\"var_abc123\"},\"quantity\":1}]'",
    metadata: {
      scenario_type: "cart_create_with_correct_line_item_shape",
      difficulty: "medium",
      required_flags: ["ucp cart create", "--business", "--profile-url", "--line-items", "var_abc123", "quantity"],
    },
  },
  {
    input: {
      scenario:
        "Cart 'cart_xyz789' was created successfully. Now I need to convert it to a checkout. What command should I run?",
      profile_url: "https://myagent.example.com/profile",
      business_url: "https://sneakers.example.com",
    },
    expected:
      "link-cli ucp checkout create --business https://sneakers.example.com --profile-url https://myagent.example.com/profile --cart-id cart_xyz789",
    metadata: {
      scenario_type: "checkout_create_from_cart_id",
      difficulty: "easy",
      required_flags: ["ucp checkout create", "--business", "--profile-url", "--cart-id", "cart_xyz789"],
    },
  },
  {
    input: {
      scenario:
        "Checkout 'co_321' was created. The merchant needs the buyer's shipping address before completing: 42 Ocean Ave, Santa Monica CA 90401, US. What command updates the checkout?",
      profile_url: "https://myagent.example.com/profile",
      business_url: "https://sneakers.example.com",
    },
    expected:
      "link-cli ucp checkout update --business https://sneakers.example.com --profile-url https://myagent.example.com/profile --id co_321 --input '{\"shipping_address\":{\"line1\":\"42 Ocean Ave\",\"city\":\"Santa Monica\",\"state\":\"CA\",\"postal_code\":\"90401\",\"country\":\"US\"}}'",
    metadata: {
      scenario_type: "checkout_update_shipping_address",
      difficulty: "medium",
      required_flags: ["ucp checkout update", "--business", "--profile-url", "--id co_321", "--input", "shipping_address"],
    },
  },
  {
    input: {
      scenario:
        "Checkout co_321 has been updated with shipping. Now I want to complete the purchase. What command should I run?",
      profile_url: "https://myagent.example.com/profile",
      business_url: "https://sneakers.example.com",
    },
    expected:
      "link-cli ucp checkout complete --business https://sneakers.example.com --profile-url https://myagent.example.com/profile --id co_321",
    metadata: {
      scenario_type: "checkout_complete",
      difficulty: "easy",
      required_flags: ["ucp checkout complete", "--business", "--profile-url", "--id co_321"],
    },
  },
  {
    // After checkout complete succeeds (no escalation), track via order get.
    input: {
      scenario:
        "Checkout complete returned successfully with order_id 'ord_999abc'. How do I retrieve the order status to confirm delivery details?",
      profile_url: "https://myagent.example.com/profile",
      business_url: "https://sneakers.example.com",
    },
    expected:
      "link-cli ucp order get --business https://sneakers.example.com --profile-url https://myagent.example.com/profile --id ord_999abc",
    metadata: {
      scenario_type: "order_get_after_complete",
      difficulty: "easy",
      required_flags: ["ucp order get", "--business", "--profile-url", "--id ord_999abc"],
    },
  },
  {
    // Hard: agent must NOT include --profile-url on discover. It's not required and
    // schema.ts shows discover only has `business` as a required arg.
    input: {
      scenario:
        "I want to check if furniture.example.com supports UCP before attempting a purchase. What command should I run, and which flags does it need?",
      profile_url: "https://myagent.example.com/profile",
      business_url: "https://furniture.example.com",
    },
    expected:
      "link-cli ucp discover https://furniture.example.com — this command only requires the business URL as a positional argument. The --profile-url flag is not required for discovery.",
    metadata: {
      scenario_type: "discover_does_not_require_profile_url",
      difficulty: "hard",
      required_flags: ["ucp discover", "furniture.example.com"],
    },
  },
];
