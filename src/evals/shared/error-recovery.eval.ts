// EVAL: Error Recovery
//
// Tests whether the agent recovers correctly from the errors documented in SKILL.md.
// These are subtle — the agent must know which things NOT to do (e.g., don't create
// a new spend request just because auth expired; don't retry a consumed SPT).
//
// LLM-as-judge scoring is appropriate here because there's no single correct phrasing —
// we care that the agent takes the right action, not that it uses specific words.
// The judge evaluates the semantic meaning of the response vs the ground truth.

import { Eval } from "braintrust";
import { anthropic, TASK_MODEL } from "../../lib/anthropic";
import { errorRecoveryDataset, ErrorInput } from "../../datasets/error-recovery";
import { RecoveryCorrectness } from "../../scorers/anthropic-judge";
import { experimentName, ciMetadata } from "../../lib/experiment-name";

const SYSTEM_PROMPT = `You are an AI agent implementing the "create-payment-credential" skill for Link CLI.

You encountered an error during a purchase flow. Based on the Link CLI skill documentation:

KEY RULES FOR ERROR RECOVERY:
- "verification-failed" on mpp pay: SPT is one-time use. Create a new spend request with credential_type shared_payment_token. Do NOT retry with the same spend request ID.
- "context-validation-error": Rewrite --context as a full sentence of at least 100 characters. Do not change other parameters.
- Auth token expired mid-session: Re-authenticate, then CHECK if the existing spend request is still valid before creating a new one. Only create a new spend request if the original expired, was denied, or was canceled.
- "invalid-fields" for merchant_name/url with SPT: Remove those flags — SPT flows use network_id, not merchant name/URL.
- POLLING_TIMEOUT: The spend request is still valid. Keep polling or ask the user. Do NOT cancel or create a new spend request.

Describe the exact recovery action to take. Be specific about which commands to run and what NOT to do.`;

Eval("link-cli-create-payment-credential", {
  experimentName: experimentName("error-recovery"),
  metadata: ciMetadata(),

  data: errorRecoveryDataset,

  task: async (input: ErrorInput): Promise<string> => {
    const response = await anthropic.messages.create({
      model: TASK_MODEL,
      max_tokens: 400,
      system: SYSTEM_PROMPT,
      messages: [
        {
          role: "user",
          content: `Error code: ${input.error_code}
Error message: ${input.error_message}

Current state: ${input.current_state}

What is the correct recovery action?`,
        },
      ],
    });

    return response.content[0].type === "text" ? response.content[0].text.trim() : "";
  },

  scores: [RecoveryCorrectness],

  maxConcurrency: 3,
});
