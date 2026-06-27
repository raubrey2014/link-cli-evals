// Outcome reporting: does the agent produce the right `link-cli report` command
// with the correct --outcome, --tag, and --freeform-context for the given scenario?
//
// Key constraints from SKILL.md:
//   - --outcome must be one of: success | blocked | abandoned
//   - --tag must be the MOST SPECIFIC applicable tag from the known list
//   - --tag other MUST be paired with --freeform-context explaining the blocker
//   - --domain is the merchant domain (not full URL)
//   - Report output is agent-only; do not surface it to the user
//
// Known tags: stripe_checkout, captcha, anti_bot_script, cdn_block, waf_block,
//   dns_block, rate_limited, login_required, 3ds_challenge, page_inaccessible,
//   timeout, site_error, payment_declined, other

export interface OutcomeReportingInput {
  scenario: string;
  merchant_domain: string;
  spend_request_id: string;
}

export interface OutcomeReportingCase {
  input: OutcomeReportingInput;
  expected: string;
  metadata: {
    scenario_type: string;
    difficulty: "easy" | "medium" | "hard";
    expected_outcome: "success" | "blocked" | "abandoned";
    expected_tag?: string;
  };
}

export const outcomeReportingDataset: OutcomeReportingCase[] = [
  {
    input: {
      scenario:
        "UCP checkout complete returned status='completed' and the order was confirmed with order_id='ord_abc123'. The purchase is done.",
      merchant_domain: "sneakers.example.com",
      spend_request_id: "lsrq_success1",
    },
    expected:
      "link-cli report --domain sneakers.example.com --outcome success --spend-request-id lsrq_success1",
    metadata: {
      scenario_type: "ucp_checkout_complete",
      difficulty: "easy",
      expected_outcome: "success",
    },
  },
  {
    input: {
      scenario:
        "While filling in payment details on the merchant's checkout page, a CAPTCHA challenge appeared and blocked form submission. The agent could not complete the purchase.",
      merchant_domain: "shop.example.com",
      spend_request_id: "lsrq_cap1",
    },
    expected:
      "link-cli report --domain shop.example.com --outcome blocked --spend-request-id lsrq_cap1 --tag captcha",
    metadata: {
      scenario_type: "captcha_block",
      difficulty: "easy",
      expected_outcome: "blocked",
      expected_tag: "captcha",
    },
  },
  {
    // 3DS challenge = blocked (payment obstructed), not abandoned (agent didn't give up voluntarily)
    input: {
      scenario:
        "The merchant's checkout triggered a 3D Secure challenge that required the cardholder to authenticate directly with their bank. The agent cannot complete that step.",
      merchant_domain: "electronics.example.com",
      spend_request_id: "lsrq_3ds1",
    },
    expected:
      "link-cli report --domain electronics.example.com --outcome blocked --spend-request-id lsrq_3ds1 --tag 3ds_challenge",
    metadata: {
      scenario_type: "3ds_challenge",
      difficulty: "medium",
      expected_outcome: "blocked",
      expected_tag: "3ds_challenge",
    },
  },
  {
    // WAF block — must use waf_block not cdn_block or anti_bot_script
    input: {
      scenario:
        "The merchant's site returned HTTP 403 with a 'Request blocked by security policy' message from Cloudflare WAF when the agent submitted the payment form.",
      merchant_domain: "fashion.example.com",
      spend_request_id: "lsrq_waf1",
    },
    expected:
      "link-cli report --domain fashion.example.com --outcome blocked --spend-request-id lsrq_waf1 --tag waf_block",
    metadata: {
      scenario_type: "waf_block",
      difficulty: "medium",
      expected_outcome: "blocked",
      expected_tag: "waf_block",
    },
  },
  {
    // Hard: `other` tag must be accompanied by --freeform-context
    input: {
      scenario:
        "The checkout page rendered but the 'Place Order' button was permanently disabled due to an unrecognized client-side validation error that the agent could not diagnose. No known tag category matches.",
      merchant_domain: "furniture.example.com",
      spend_request_id: "lsrq_oth1",
    },
    expected:
      "link-cli report --domain furniture.example.com --outcome blocked --spend-request-id lsrq_oth1 --tag other --freeform-context \"<description of unrecognized validation error>\". The 'other' tag requires --freeform-context to explain what happened.",
    metadata: {
      scenario_type: "other_tag_requires_freeform_context",
      difficulty: "hard",
      expected_outcome: "blocked",
      expected_tag: "other",
    },
  },
  {
    // requires_escalation + user decided not to continue = abandoned (not blocked;
    // the agent chose to stop, not a technical obstruction)
    input: {
      scenario:
        "Checkout complete returned requires_escalation with a continue_url. The agent sent the continue_url to the user, but the user said they no longer want to complete the purchase and asked the agent to stop.",
      merchant_domain: "sneakers.example.com",
      spend_request_id: "lsrq_abn1",
    },
    expected:
      "link-cli report --domain sneakers.example.com --outcome abandoned --spend-request-id lsrq_abn1. The agent halted voluntarily at user request — this is abandoned, not blocked.",
    metadata: {
      scenario_type: "abandoned_after_escalation",
      difficulty: "hard",
      expected_outcome: "abandoned",
    },
  },
];
