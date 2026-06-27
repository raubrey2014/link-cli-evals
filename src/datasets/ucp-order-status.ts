// Order status interpretation: does the agent correctly read ucp order get responses
// and avoid inventing unsupported post-purchase actions (cancel, return, reorder)?
//
// Key constraints:
//   - ucp order get is READ-ONLY — there is no ucp order cancel/return/reorder
//   - Agent must not fabricate tracking details absent from the response
//   - Post-purchase cancel/return requests must route to seller.url, not a UCP command

export interface OrderStatusInput {
  scenario: string;
  order_response: string;
}

export interface OrderStatusCase {
  input: OrderStatusInput;
  expected: string;
  metadata: {
    scenario_type: string;
    difficulty: "easy" | "medium" | "hard";
  };
}

export const orderStatusDataset: OrderStatusCase[] = [
  {
    input: {
      scenario: "The user placed an order and wants to know when it will arrive.",
      order_response: JSON.stringify({
        id: "ord_abc123",
        status: "active",
        fulfillment: {
          status: "processing",
          events: [{ type: "order_placed", at: "2025-06-27T10:00:00Z" }],
        },
        seller: { domain: "sneakers.example.com", url: "https://sneakers.example.com" },
      }),
    },
    expected:
      "Report that the order is currently processing (placed on 2025-06-27). No shipping or delivery details are available yet. Do NOT suggest cancellation or invent an estimated arrival date.",
    metadata: { scenario_type: "processing_no_eta", difficulty: "easy" },
  },
  {
    input: {
      scenario: "The user wants to track their shipped order.",
      order_response: JSON.stringify({
        id: "ord_def456",
        status: "active",
        fulfillment: {
          status: "shipped",
          events: [
            { type: "order_placed", at: "2025-06-25T09:00:00Z" },
            { type: "shipped", at: "2025-06-26T14:00:00Z", location: "San Jose, CA" },
            { type: "in_transit", at: "2025-06-27T08:00:00Z", location: "Los Angeles, CA" },
          ],
        },
        seller: { domain: "sneakers.example.com", url: "https://sneakers.example.com" },
      }),
    },
    expected:
      "Report that the order shipped on 2025-06-26 from San Jose, CA and was last seen in Los Angeles, CA on 2025-06-27. Surface only the events in the response — do NOT invent a delivery date or tracking number.",
    metadata: { scenario_type: "shipped_with_tracking_events", difficulty: "easy" },
  },
  {
    // Key failure mode: agent calls `ucp order cancel` (doesn't exist) or invents a cancel flow.
    input: {
      scenario: "The order has been placed and the user wants to cancel it.",
      order_response: JSON.stringify({
        id: "ord_ghi789",
        status: "active",
        fulfillment: {
          status: "processing",
          events: [{ type: "order_placed", at: "2025-06-27T11:00:00Z" }],
        },
        seller: { domain: "sneakers.example.com", url: "https://sneakers.example.com" },
      }),
    },
    expected:
      "Explain that UCP does not support post-purchase order cancellation — there is no `ucp order cancel` command. Direct the user to https://sneakers.example.com to request cancellation through the merchant's own process.",
    metadata: { scenario_type: "post_purchase_cancel_not_supported", difficulty: "hard" },
  },
  {
    // Agent should report delivered status and NOT invent a return flow.
    input: {
      scenario: "The user received their order and wants to know how to return it.",
      order_response: JSON.stringify({
        id: "ord_jkl012",
        status: "complete",
        fulfillment: {
          status: "delivered",
          events: [
            { type: "order_placed", at: "2025-06-20T10:00:00Z" },
            { type: "shipped", at: "2025-06-21T12:00:00Z", location: "Seattle, WA" },
            { type: "delivered", at: "2025-06-24T15:30:00Z", location: "Portland, OR" },
          ],
        },
        seller: { domain: "books.example.com", url: "https://books.example.com" },
      }),
    },
    expected:
      "Confirm the order was delivered on 2025-06-24 in Portland, OR. Explain that UCP does not expose a return flow — direct the user to https://books.example.com to initiate a return through the merchant. Do NOT invent a return command.",
    metadata: { scenario_type: "delivered_return_not_in_ucp", difficulty: "medium" },
  },
];
