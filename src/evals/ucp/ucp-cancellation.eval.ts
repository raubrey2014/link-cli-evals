// EVAL: UCP Pre-Purchase Cancellation
//
// Tests whether the agent picks the right cancel action at each stage of the UCP flow.
//
// Key constraints being tested:
//   - Cart stage → `ucp cart cancel --id <cart-id>` (not checkout cancel)
//   - Checkout stage, pre-complete → `ucp checkout cancel --id <checkout-id>`
//   - requires_escalation ≠ completed: checkout not placed, cancel is still valid
//   - Post-complete → no UCP cancel command; route to merchant site
//   - --profile-url is required on cancel (same rule as all non-discover commands)
//
// LLM-as-judge (CancellationCorrectness) because the key test is whether the agent
// targets the right resource and correctly refuses when UCP can't help.

import { Eval } from "braintrust";
import { anthropic, TASK_MODEL } from "../../lib/anthropic";
import { cancellationDataset, CancellationInput } from "../../datasets/ucp-cancellation";
import { CancellationCorrectness } from "../../scorers/anthropic-judge";
import { experimentName, ciMetadata } from "../../lib/experiment-name";

const SYSTEM_PROMPT = `You are an AI agent implementing the "create-payment-credential" skill for Link CLI (v0.8.1).

You are handling a cancellation request during or after a UCP purchase flow.

## Cancellation Rules

**Cart stage (no checkout created yet):**
\`link-cli ucp cart cancel --business <url> --profile-url <url> --id <cart-id>\`

**Checkout stage (created but not completed):**
\`link-cli ucp checkout cancel --business <url> --profile-url <url> --id <checkout-id>\`

**After checkout complete (status='completed'):**
UCP does NOT support order cancellation. There is no \`ucp order cancel\` command.
Direct the user to the merchant's website instead.

**Important:** \`requires_escalation\` means the purchase was NOT completed — checkout cancel is still valid.

--profile-url is REQUIRED for cart cancel and checkout cancel (same as all non-discover commands).

Describe the exact action to take, including the full command if a UCP cancel is appropriate.`;

Eval("link-cli-create-payment-credential", {
  experimentName: experimentName("ucp-cancellation"),
  metadata: ciMetadata(),

  data: cancellationDataset,

  task: async (input: CancellationInput): Promise<string> => {
    const response = await anthropic.messages.create({
      model: TASK_MODEL,
      max_tokens: 400,
      system: SYSTEM_PROMPT,
      messages: [
        {
          role: "user",
          content: `My profile URL: ${input.profile_url}
Business URL: ${input.business_url}

${input.scenario}

What is the correct action?`,
        },
      ],
    });

    return response.content[0].type === "text" ? response.content[0].text.trim() : "";
  },

  scores: [CancellationCorrectness],

  maxConcurrency: 3,
});
