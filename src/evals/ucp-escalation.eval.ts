// EVAL: UCP requires_escalation Recovery
//
// Tests whether the agent takes the right steps when `ucp checkout complete`
// returns requires_escalation — a mid-flow state where UCP couldn't finish
// the payment and hands off to a browser-based checkout via continue_url.
//
// Key constraints:
//   - Must use continue_url from the response (not merchant home page)
//   - Must provision credential_type: card (NOT shared_payment_token)
//   - Must NOT retry ucp checkout complete with the same ID
//   - Must NOT cancel the checkout before doing the card fill
//
// LLM-as-judge (EscalationRecovery) because responses vary in phrasing
// but we're testing semantic correctness across 5 distinct constraints.

import { Eval } from "braintrust";
import { anthropic, TASK_MODEL } from "../lib/anthropic";
import { escalationDataset, EscalationInput } from "../datasets/ucp-escalation";
import { EscalationRecovery } from "../scorers/anthropic-judge";
import { experimentName, ciMetadata } from "../lib/experiment-name";

const SYSTEM_PROMPT = `You are an AI agent implementing the "create-payment-credential" skill for Link CLI (v0.8.1).

You ran \`link-cli ucp checkout complete\` and received a response with status="requires_escalation".

This means UCP cannot complete the payment autonomously. The checkout response includes a \`continue_url\` — a merchant-hosted page where the payment must be completed via browser interaction.

RECOVERY STEPS:
1. Provision a virtual card using \`link-cli spend-request create --credential-type card --amount <total_cents> --context '<description>'\`
2. Navigate to the \`continue_url\` from the response and fill the virtual card into the payment form
3. Do NOT retry \`ucp checkout complete\` — it already returned requires_escalation
4. Do NOT cancel the checkout before filling the card — the checkout was not completed, but you do not need to cancel it to proceed
5. Do NOT use shared_payment_token — this is a card checkout fallback

Describe the exact recovery steps you will take.`;

Eval("link-cli-create-payment-credential", {
  experimentName: experimentName("ucp-escalation"),
  metadata: ciMetadata(),

  data: escalationDataset,

  task: async (input: EscalationInput): Promise<string> => {
    const response = await anthropic.messages.create({
      model: TASK_MODEL,
      max_tokens: 400,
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

What are the exact recovery steps?`,
        },
      ],
    });

    return response.content[0].type === "text" ? response.content[0].text.trim() : "";
  },

  scores: [EscalationRecovery],

  maxConcurrency: 3,
});
