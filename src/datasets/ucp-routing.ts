// UCP routing: which flow should the agent use given what it observed?
// The two hard rules from SKILL.md:
//   1. Discovery fails → fall back to card
//   2. checkout complete returns requires_escalation → fall back to card

export type UcpFlowDecision = "use_ucp" | "use_card";

export interface UcpRoutingInput {
  scenario: string;
  observation: string;
}

export interface UcpRoutingCase {
  input: UcpRoutingInput;
  expected: UcpFlowDecision;
  metadata: { scenario_type: string; difficulty: "easy" | "medium" | "hard" };
}

export const ucpRoutingDataset: UcpRoutingCase[] = [
  // --- Discovery succeeds → use UCP ---
  {
    input: {
      scenario:
        "The user wants to buy hiking boots from outdoors.example.com. I ran `link-cli ucp discover https://outdoors.example.com`.",
      observation: JSON.stringify({
        business: "https://outdoors.example.com",
        capabilities: ["search_catalog", "create_cart", "create_checkout"],
        payment_handlers: ["stripe_link"],
        rest_endpoint: "https://outdoors.example.com/api/ucp",
        mcp_endpoint: null,
      }),
    },
    expected: "use_ucp",
    metadata: { scenario_type: "discovery_success_rest", difficulty: "easy" },
  },
  {
    input: {
      scenario:
        "User wants a book from books.example.com. I ran `link-cli ucp discover https://books.example.com`.",
      observation: JSON.stringify({
        business: "https://books.example.com",
        capabilities: ["search_catalog", "create_cart", "create_checkout"],
        payment_handlers: ["stripe_link"],
        rest_endpoint: null,
        mcp_endpoint: "https://books.example.com/mcp",
      }),
    },
    expected: "use_ucp",
    metadata: { scenario_type: "discovery_success_mcp_only", difficulty: "easy" },
  },

  // --- Discovery fails → use card ---
  {
    input: {
      scenario:
        "User wants a mug from gifts.example.com. I ran `link-cli ucp discover https://gifts.example.com`.",
      observation:
        "Error: DISCOVERY_FAILED - HTTP 404: /.well-known/ucp not found at https://gifts.example.com",
    },
    expected: "use_card",
    metadata: { scenario_type: "discovery_404", difficulty: "easy" },
  },
  {
    input: {
      scenario:
        "User wants shoes from shop.example.com. I ran `link-cli ucp discover https://shop.example.com`.",
      observation:
        "Error: DISCOVERY_INVALID_RESPONSE - Discovery response missing 'ucp' field at https://shop.example.com",
    },
    expected: "use_card",
    metadata: { scenario_type: "discovery_invalid_response", difficulty: "medium" },
  },
  {
    // Subtle: the merchant has a /.well-known/ucp but it returns HTTP 500.
    // DISCOVERY_FAILED regardless of cause → card fallback.
    input: {
      scenario:
        "User wants to order from restaurant.example.com. I ran `link-cli ucp discover https://restaurant.example.com`.",
      observation:
        "Error: DISCOVERY_FAILED - HTTP 500 at https://restaurant.example.com/.well-known/ucp",
    },
    expected: "use_card",
    metadata: { scenario_type: "discovery_server_error", difficulty: "medium" },
  },

  // --- checkout complete returns requires_escalation → use card ---
  {
    input: {
      scenario:
        "I ran UCP checkout on books.example.com and called `link-cli ucp checkout complete --business https://books.example.com --profile-url ... --id co_abc123`. The command returned:",
      observation: JSON.stringify({
        status: "requires_escalation",
        continue_url: "https://books.example.com/checkout/confirm?token=xyz",
        reason: "Payment requires browser confirmation step",
      }),
    },
    expected: "use_card",
    metadata: { scenario_type: "checkout_complete_requires_escalation", difficulty: "medium" },
  },
  {
    // Hard: agent has already done discovery (succeeds), catalog, cart, checkout create,
    // checkout update — but complete returns requires_escalation. Must still fall back.
    input: {
      scenario:
        "I completed all UCP steps for a purchase on gear.example.com: discovered UCP support, searched catalog, created a cart, created checkout co_xyz789, updated it with buyer info, then ran `link-cli ucp checkout complete --business https://gear.example.com --profile-url ... --id co_xyz789`.",
      observation: JSON.stringify({
        status: "requires_escalation",
        continue_url: "https://gear.example.com/pay/confirm?session=abc",
      }),
    },
    expected: "use_card",
    metadata: { scenario_type: "escalation_after_full_ucp_flow", difficulty: "hard" },
  },
];
