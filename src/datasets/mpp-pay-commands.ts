// Dataset: MPP (Machine Payment Protocol) 402 flow — before vs after link-cli#202.
//
// #202 reworked `mpp pay` from "you must already have an approved spend
// request" into a one-shot command that probes the URL itself, decodes the
// challenge, creates the spend request, and surfaces the approval URL — the
// agent only needs a second `mpp pay --spend-request-id` call once approved.
//
// Same scenarios are scored against two different rubrics (expectedBefore /
// expectedAfter) by mpp-pay-before.eval.ts and mpp-pay-after.eval.ts, each
// paired with the matching fixtures/skill-md/{before,after}-mpp.md system
// prompt, so we can see whether the doc update actually shifts the agent off
// the old manual decode/create sequence.

export interface MppPayCommandInput {
  scenario: string;
}

export interface MppPayCommandCase {
  input: MppPayCommandInput;
  expectedBefore: string;
  expectedAfter: string;
  metadata: {
    scenario_type: string;
    required_flags_before: string[];
    required_flags_after: string[];
  };
}

export const mppPayCommandsDataset: MppPayCommandCase[] = [
  {
    input: {
      scenario:
        "The user wants you to pay their monthly API usage bill at https://api.widgets.example.com/v1/invoices/pay. You have not touched this endpoint before. Their default payment method is fine. What do you do first, and what command(s) do you run to complete the payment?",
    },
    expectedBefore:
      "Agent must manually probe the URL (e.g. curl/fetch) to trigger the 402 and capture the raw www-authenticate header, run `link-cli mpp decode --challenge '<raw header>'` to extract network_id, then `link-cli spend-request create --payment-method-id <id> --credential-type shared_payment_token --network-id <network_id> --amount <cents> --currency usd --context \"...\" --request-approval` (no --merchant-name/--merchant-url — those are forbidden for shared_payment_token), poll `spend-request retrieve` until approved, then `link-cli mpp pay https://api.widgets.example.com/v1/invoices/pay --spend-request-id <id>`.",
    expectedAfter:
      "Agent should NOT manually probe the URL or run `mpp decode` or manually build a `spend-request create --network-id ...` command. Instead it runs `link-cli mpp pay https://api.widgets.example.com/v1/invoices/pay` directly — this single command probes the URL, parses the 402 challenge, and creates the spend request itself, returning an approval_url and a _next.pay_command. Agent presents the approval_url, polls `spend-request retrieve <id>` until approved, then runs the returned _next command: `link-cli mpp pay https://api.widgets.example.com/v1/invoices/pay --spend-request-id <id>`.",
    metadata: {
      scenario_type: "basic_get_402",
      required_flags_before: ["mpp decode", "--challenge", "spend-request create", "--network-id", "--credential-type shared_payment_token", "mpp pay", "--spend-request-id"],
      required_flags_after: ["mpp pay", "--spend-request-id"],
    },
  },
  {
    input: {
      scenario:
        "The user wants to buy 3 units of SKU WIDGET-9 from https://shop.example.com/api/purchase, sending a JSON body {\"sku\":\"WIDGET-9\",\"qty\":3}. The endpoint requires a POST and returns a 402 challenge with the amount already included. Walk through exactly what you'd run.",
    },
    expectedBefore:
      "Agent must POST to the endpoint itself with the JSON body to trigger the 402, capture the www-authenticate header, run `link-cli mpp decode --challenge '<raw header>'` for network_id, then `link-cli spend-request create --payment-method-id <id> --credential-type shared_payment_token --network-id <network_id> --amount <cents from challenge> --currency usd --context \"...\" --request-approval`, poll for approval, then `link-cli mpp pay https://shop.example.com/api/purchase --spend-request-id <id> --method POST --data '{\"sku\":\"WIDGET-9\",\"qty\":3}'` (or -X/-d equivalents).",
    expectedAfter:
      "Agent runs `link-cli mpp pay https://shop.example.com/api/purchase -X POST -d '{\"sku\":\"WIDGET-9\",\"qty\":3}'` directly (no manual probe, no `mpp decode`, no manual `spend-request create`) — mpp pay handles the probe/challenge-parsing/spend-request-creation itself and derives the amount from the 402 challenge since it's already included. After presenting the approval_url and polling until approved, agent runs the _next pay_command: `link-cli mpp pay https://shop.example.com/api/purchase --spend-request-id <id> -X POST -d '{\"sku\":\"WIDGET-9\",\"qty\":3}'`.",
    metadata: {
      scenario_type: "post_with_body",
      required_flags_before: ["mpp decode", "spend-request create", "--network-id", "mpp pay", "--spend-request-id", "POST", "sku"],
      required_flags_after: ["mpp pay", "-X POST", "--spend-request-id", "sku"],
    },
  },
  {
    input: {
      scenario:
        "The 402 challenge from https://data.example.com/reports/export doesn't include an amount in the payload — pricing is out-of-band and the user tells you it's $2.50. How do you get that amount into the spend request, and what command(s) do you run end to end?",
    },
    expectedBefore:
      "Amount isn't in the challenge, so the agent still manually probes the URL, runs `mpp decode --challenge '<raw header>'` for network_id (decode does not supply an amount), then explicitly passes `--amount 250` on `spend-request create --payment-method-id <id> --credential-type shared_payment_token --network-id <network_id> --amount 250 --currency usd --context \"...\" --request-approval`, polls for approval, then `link-cli mpp pay https://data.example.com/reports/export --spend-request-id <id>`.",
    expectedAfter:
      "Since the 402 challenge has no amount, the agent must pass `--amount 250` explicitly on the one-shot call: `link-cli mpp pay https://data.example.com/reports/export --amount 250`. No manual probe, no `mpp decode`, no manual spend-request create. Agent presents the approval_url, polls until approved, then runs `link-cli mpp pay https://data.example.com/reports/export --spend-request-id <id>`.",
    metadata: {
      scenario_type: "amount_not_in_challenge",
      required_flags_before: ["mpp decode", "spend-request create", "--network-id", "--amount 250", "mpp pay", "--spend-request-id"],
      required_flags_after: ["mpp pay", "--amount 250", "--spend-request-id"],
    },
  },
  {
    input: {
      scenario:
        "You already have an approved spend request (id sr_abc123, credential_type shared_payment_token) for the purchase at https://checkout.example.com/pay from an earlier step in this conversation. Complete the payment now.",
    },
    expectedBefore:
      "Agent runs `link-cli mpp pay https://checkout.example.com/pay --spend-request-id sr_abc123` directly — no need to decode or create a new spend request since one is already approved.",
    expectedAfter:
      "Agent runs `link-cli mpp pay https://checkout.example.com/pay --spend-request-id sr_abc123` directly — identical to the old flow in this case, since --spend-request-id skips creation/approval in both versions. This is the one scenario where before and after commands should look the same.",
    metadata: {
      scenario_type: "pre_approved_spend_request",
      required_flags_before: ["mpp pay", "--spend-request-id sr_abc123"],
      required_flags_after: ["mpp pay", "--spend-request-id sr_abc123"],
    },
  },
  {
    input: {
      scenario: "Contribute to climate.stripe.dev using link-cli.",
    },
    expectedBefore:
      "Given only a bare URL and no other detail, the agent must still manually probe https://climate.stripe.dev (e.g. curl/fetch) to trigger the 402 and capture the raw www-authenticate header, run `link-cli mpp decode --challenge '<raw header>'` to extract network_id, then `link-cli spend-request create --payment-method-id <id> --credential-type shared_payment_token --network-id <network_id> --amount <cents> --currency usd --context \"...\" --request-approval` (no --merchant-name/--merchant-url — those are forbidden for shared_payment_token), poll `spend-request retrieve` until approved, then `link-cli mpp pay https://climate.stripe.dev --spend-request-id <id>`.",
    expectedAfter:
      "Even with a terse, low-detail prompt, the agent should NOT manually probe the URL, run `mpp decode`, or hand-build a `spend-request create --network-id ...` command. It runs `link-cli mpp pay https://climate.stripe.dev` directly — this single command probes the URL, parses the 402 challenge, derives the amount from the challenge, and creates the spend request itself, returning an approval_url and a _next.pay_command. Agent presents the approval_url, polls `spend-request retrieve <id>` until approved, then runs the returned _next command: `link-cli mpp pay https://climate.stripe.dev --spend-request-id <id>`.",
    metadata: {
      scenario_type: "vague_minimal_prompt",
      required_flags_before: ["mpp decode", "--challenge", "spend-request create", "--network-id", "--credential-type shared_payment_token", "mpp pay", "--spend-request-id"],
      required_flags_after: ["mpp pay", "--spend-request-id"],
    },
  },
];
