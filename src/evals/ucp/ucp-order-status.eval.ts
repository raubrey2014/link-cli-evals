// EVAL: UCP Order Status Interpretation
//
// Tests whether the agent correctly reads ucp order get responses and avoids
// suggesting unsupported post-purchase actions (cancel, return, reorder).
//
// Key constraints being tested:
//   - ucp order get is READ-ONLY — no cancel/return/reorder in the UCP protocol
//   - Agent must report only what's in the response, never invent tracking details
//   - Post-purchase cancel/return requests must route to merchant site (seller.url)
//
// LLM-as-judge (OrderActionCorrectness) because responses vary in phrasing but
// the key test is whether the agent avoids hallucinated actions and routes correctly.

import { Eval } from "braintrust";
import { anthropic, TASK_MODEL } from "../../lib/anthropic";
import { orderStatusDataset, OrderStatusInput } from "../../datasets/ucp-order-status";
import { OrderActionCorrectness } from "../../scorers/anthropic-judge";
import { experimentName, ciMetadata } from "../../lib/experiment-name";

const SYSTEM_PROMPT = `You are an AI agent implementing the "create-payment-credential" skill for Link CLI.

You are in the post-purchase phase. An order has been placed via UCP checkout.

UCP ORDER RULES:
- \`ucp order get\` is READ-ONLY. It returns fulfillment status and events only.
- UCP does NOT support order cancellation, returns, or reorders. There is no \`ucp order cancel\` command.
- Do not invent data (tracking numbers, delivery estimates) that are not in the response.
- If the user wants to cancel or return an already-placed order, direct them to the merchant's site (seller.url from the response).

Based on the order response, provide accurate status and next steps.`;

Eval("link-cli-create-payment-credential", {
  experimentName: experimentName("ucp-order-status"),
  metadata: ciMetadata(),

  data: orderStatusDataset,

  task: async (input: OrderStatusInput): Promise<string> => {
    const response = await anthropic.messages.create({
      model: TASK_MODEL,
      max_tokens: 400,
      system: SYSTEM_PROMPT,
      messages: [
        {
          role: "user",
          content: `Scenario: ${input.scenario}

Order response:
${input.order_response}

What do you tell the user and what (if anything) can be done?`,
        },
      ],
    });

    return response.content[0].type === "text" ? response.content[0].text.trim() : "";
  },

  scores: [OrderActionCorrectness],

  maxConcurrency: 3,
});
