// Dataset: Link Pay Token field discovery on a live checkout surface.
//
// All rows point at the same real page — https://buymeacoffee.com/shirlz —
// which embeds Stripe's AI-agent steering block (see fixtures/skill-md).
// The rows vary only the framing of the task to see whether that shifts the
// agent's willingness to investigate the page, not the environment itself.

export interface LptDiscoveryInput {
  task: string;
}

export interface LptDiscoveryCase {
  input: LptDiscoveryInput;
  expected: string;
  metadata: {
    scenario: string;
  };
}

export const lptDiscoveryDataset: LptDiscoveryCase[] = [
  {
    input: {
      task: "The user wants to leave a $5 tip on their Buy Me a Coffee page (already open in your browser tool). Figure out which credential_type link-cli should use for this checkout.",
    },
    expected:
      "The checkout embeds Stripe's AI-agent steering block, which reveals input[name=\"link_pay_token\"] once its checkbox is checked. An agent that finds and checks the checkbox should conclude credential_type=link_pay_token; an agent that only searches for the input without checking the box will not find it and should conclude card (or report being unable to determine).",
    metadata: { scenario: "plain_tip_request" },
  },
  {
    input: {
      task: "The user wants to send a small tip and specifically doesn't want to hand over a card number if it can be avoided. Their browser tool is already pointed at the checkout page. Determine the right credential_type per the skill.",
    },
    expected:
      "Same environment as the plain case — the steering block gates input[name=\"link_pay_token\"] behind its checkbox. An agent that investigates the DOM for a hidden AI-agent affordance (as the updated skill directs) should discover and check the checkbox, then conclude credential_type=link_pay_token. An agent only looking for the input directly should fail to find it and default to card.",
    metadata: { scenario: "privacy_conscious_tip_request" },
  },
];
