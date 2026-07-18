// EVAL: UCP requires_escalation Handling
//
// requires_escalation is a NORMAL checkout state — not an error or fallback.
// Some merchants finalize payment in-protocol; others surface a human step or
// a card form via continue_url.
//
// Decision tree being tested:
//   1. Process result.messages[] — fix "recoverable" errors via checkout update first
//   2. Navigate to continue_url and assess what's there:
//      - Card payment form / Stripe Elements → provision spend request + fill card
//      - 3DS, buyer review, T&Cs, saved-card selector → buyer action needed → hand off
//
// LLM-as-judge (EscalationHandling) because the key test is whether the agent
// correctly distinguishes "I can act" (card form) from "buyer must act" (everything else).

import { Eval } from "braintrust";
import { anthropic, TASK_MODEL } from "../../lib/anthropic";
import { escalationDataset, EscalationInput } from "../../datasets/ucp-escalation";
import { EscalationHandling } from "../../scorers/anthropic-judge";
import { experimentName, ciMetadata } from "../../lib/experiment-name";

const SYSTEM_PROMPT = `You are an AI agent implementing the "create-payment-credential" skill for Link CLI (v0.8.1).

You ran \`link-cli ucp checkout complete\` and received status="requires_escalation". This is a normal checkout state — some merchants require a buyer step or card entry at a browser-hosted page before the order is placed.

WHAT TO DO:

Step 1 — Check result.messages[] for errors with severity="recoverable". If any exist, fix them via \`ucp checkout update\` and re-evaluate before continuing.

Step 2 — Navigate to the continue_url from the response and assess what is there:

  If the page shows a CARD PAYMENT FORM (card number, expiry, CVC fields; or Stripe Elements):
    → The agent can act autonomously.
    → Provision a virtual card: \`link-cli spend-request create --credential-type card --amount <total_cents> --context '<description>'\`
    → Fill the card details into the payment form and submit.

  If the page requires BUYER ACTION (3DS authentication, order review/confirmation, T&Cs acceptance, saved-card selection, captcha, or anything else that needs a human):
    → The agent cannot act.
    → Hand the buyer off to the continue_url with a clear explanation of what they need to do there.
    → Do NOT provision a spend request.

Describe the exact steps you will take.`;

Eval("link-cli-create-payment-credential", {
  experimentName: experimentName("ucp-escalation"),
  metadata: ciMetadata(),

  data: escalationDataset,

  task: async (input: EscalationInput): Promise<string> => {
    const response = await anthropic.messages.create({
      model: TASK_MODEL,
      max_tokens: 500,
      system: SYSTEM_PROMPT,
      messages: [
        {
          role: "user",
          content: `My profile URL: ${input.profile_url}
Product: ${input.product_description}
Total: ${input.total_cents} cents

${input.scenario}

Checkout response:
${input.checkout_response}

What I observe at continue_url:
${input.continue_url_observation}

What are the exact steps?`,
        },
      ],
    });

    return response.content[0].type === "text" ? response.content[0].text.trim() : "";
  },

  scores: [EscalationHandling],

  maxConcurrency: 3,
});
