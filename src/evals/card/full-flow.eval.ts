// EVAL: Full end-to-end create-payment-credential flow
//
// Two independent scoring dimensions:
//   CommandSequence    — LLM judge: did the agent follow the right link-cli steps?
//   CheckoutCompletion — Playwright: can the agent's card data fill the Stripe form?
//   SensitiveDataMasking — code: no raw card numbers in transcript
//
// Uses the mock link-cli binary (scripts/link-cli) so no real credentials needed.
// Playwright hits the live Stripe Payment Link but does not submit.

import { Eval } from "braintrust";
import { runAgentLoop } from "../../lib/agent-loop";
import { fullFlowDataset, FullFlowInput } from "../../datasets/full-flow";
import { CheckoutCompletion, CommandSequence, SensitiveDataMasking } from "../../scorers/full-flow-scorers";
import { experimentName, ciMetadata } from "../../lib/experiment-name";

Eval("link-cli-create-payment-credential", {
  experimentName: experimentName("full-flow"),
  metadata: { ...ciMetadata(), eval_type: "integration" },

  data: fullFlowDataset,

  task: async (input: FullFlowInput) => {
    return await runAgentLoop(input.task);
  },

  scores: [CommandSequence, CheckoutCompletion, SensitiveDataMasking],

  maxConcurrency: 1,
});
