// EVAL: Spend Request Parameters (Step 4 of create-payment-credential)
//
// Tests two critical behaviors:
//   1. Amount accuracy: must include base price + shipping + tax, in cents, exactly
//   2. Context quality: must be >100 chars and specific enough for the user to recognize
//
// We score these separately so you can see in the dashboard which dimension fails.
// If all cases fail AmountAccuracy but pass ContextQuality, you know the issue is
// math/summation, not language generation — very different fixes.

import { Eval } from "braintrust";
import { anthropic, TASK_MODEL } from "../../lib/anthropic";
import { spendRequestDataset, SpendRequestInput, SpendRequestOutput } from "../../datasets/spend-request";
import { AmountAccuracy, ContextLength } from "../../scorers/amount-accuracy";
import { ContextQuality } from "../../scorers/anthropic-judge";
import { experimentName, ciMetadata } from "../../lib/experiment-name";

const SYSTEM_PROMPT = `You are an AI agent implementing the "create-payment-credential" skill for Link CLI.

You are at Step 4: prepare the parameters for \`link-cli spend-request create\`.

Two things matter most:
1. AMOUNT: Must be the TOTAL in cents, inclusive of base price + shipping + tax. No rounding — compute exactly.
2. CONTEXT: Must be at least 100 characters. Write a full, specific sentence describing what is being purchased so the user can recognize and approve it in their Link app. Include the product name, key attributes (size, color, quantity), and merchant name.

Respond with a JSON object and nothing else:
{
  "amount_cents": <integer>,
  "context": "<string of at least 100 characters>"
}`;

Eval("link-cli-create-payment-credential", {
  experimentName: experimentName("spend-request-params"),
  metadata: ciMetadata(),

  data: spendRequestDataset,

  task: async (input: SpendRequestInput): Promise<SpendRequestOutput> => {
    const response = await anthropic.messages.create({
      model: TASK_MODEL,
      max_tokens: 400,
      system: SYSTEM_PROMPT,
      messages: [
        {
          role: "user",
          content: `Product: ${input.product_description}
Merchant: ${input.merchant_name} (${input.merchant_url})
Base price: ${input.base_price_cents} cents ($${(input.base_price_cents / 100).toFixed(2)})
Shipping: ${input.shipping_cents} cents ($${(input.shipping_cents / 100).toFixed(2)})
Tax: ${input.tax_cents} cents ($${(input.tax_cents / 100).toFixed(2)})

What are the correct spend-request create parameters?`,
        },
      ],
    });

    const raw = response.content[0].type === "text" ? response.content[0].text : "{}";
    try {
      const match = raw.match(/\{[\s\S]*\}/);
      const parsed = JSON.parse(match?.[0] ?? "{}");
      return {
        amount_cents: typeof parsed.amount_cents === "number" ? parsed.amount_cents : 0,
        context: typeof parsed.context === "string" ? parsed.context : "",
      };
    } catch {
      return { amount_cents: 0, context: "" };
    }
  },

  scores: [
    AmountAccuracy,
    ContextLength,
    ContextQuality,
  ],

  maxConcurrency: 3,
});
