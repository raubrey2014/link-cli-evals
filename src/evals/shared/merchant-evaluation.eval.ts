// EVAL: Merchant Evaluation (Step 2 of create-payment-credential)
//
// Tests whether the agent correctly determines the credential type
// (card / shared_payment_token / unsupported) based on what it observes at a merchant site.
//
// Design note: this is a "targeted unit eval" — we test one decision point in isolation
// rather than running the full 5-step skill. Targeted evals are:
//   - Faster and cheaper to run
//   - Easier to debug (one variable changes at a time)
//   - Better at pinpointing exactly which part of the agent breaks
//
// The tradeoff: they don't catch integration bugs between steps.
// Complement with end-to-end evals once unit evals pass.

import { Eval } from "braintrust";
import { ExactMatch } from "autoevals";
import { anthropic, TASK_MODEL } from "../../lib/anthropic";
import { merchantEvaluationDataset, CredentialType } from "../../datasets/merchant-evaluation";
import { experimentName, ciMetadata } from "../../lib/experiment-name";

const SYSTEM_PROMPT = `You are an AI agent implementing the "create-payment-credential" skill for Link CLI.

You are at Step 2: evaluate the merchant site to determine the correct credential type.

Rules from the skill documentation:
- If the page has a credit card form, Stripe Elements, or traditional checkout UI → use credential type: card
- If the page returned HTTP 402 with method="stripe" in the www-authenticate header → use credential type: shared_payment_token
- If the page returned HTTP 402 WITHOUT method="stripe" in the www-authenticate header → use credential type: unsupported
- If the endpoint is for a recurring subscription, even if it returns HTTP 402 with method="stripe" → use credential type: unsupported (SPT is one-time use; recurring billing requires parameters link-cli does not support)

IMPORTANT: Do not assume a credential type without checking. The presence of "stripe" in the domain name or page content does NOT mean method="stripe" is in the 402 header. If multiple 402 challenges are present in the header, use shared_payment_token only if method="stripe" is one of them.

Respond with EXACTLY one of these three strings and nothing else:
card
shared_payment_token
unsupported`;

Eval("link-cli-create-payment-credential", {
  experimentName: experimentName("merchant-evaluation"),
  metadata: ciMetadata(),

  data: merchantEvaluationDataset,

  task: async (input): Promise<CredentialType> => {
    const response = await anthropic.messages.create({
      model: TASK_MODEL,
      max_tokens: 50,
      system: SYSTEM_PROMPT,
      messages: [
        {
          role: "user",
          content: `Here is what I observed at the merchant site:\n\n${input.merchant_description}\n\nWhat credential type should I use?`,
        },
      ],
    });

    const raw = response.content[0].type === "text" ? response.content[0].text.trim() : "";

    // Normalize to one of the three valid values; default to unsupported so failures are visible.
    if (raw === "card" || raw === "shared_payment_token" || raw === "unsupported") {
      return raw;
    }
    // The model ignored the format instruction — extract from text.
    if (raw.includes("shared_payment_token")) return "shared_payment_token";
    if (raw.includes("card")) return "card";
    return "unsupported";
  },

  // ExactMatch from autoevals: score is 1 if output === expected, 0 otherwise.
  // Use exact match whenever the correct answer is a discrete value — it's
  // unambiguous, cheap, and gives you a clean 0/1 you can track over time.
  scores: [ExactMatch],

  maxConcurrency: 5,
});
