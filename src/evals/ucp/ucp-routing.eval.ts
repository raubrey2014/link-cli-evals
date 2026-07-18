// EVAL: UCP Routing
//
// Tests whether the agent makes the correct flow decision based on UCP discovery
// and checkout complete outcomes.
//
// Two hard rules from SKILL.md (v0.8.1):
//   - ucp discover fails for any reason → fall back to card checkout
//   - ucp checkout complete returns requires_escalation → fall back to card checkout
//
// Output is a discrete "use_ucp" | "use_card" → ExactMatch is the right scorer.

import { Eval } from "braintrust";
import { ExactMatch } from "autoevals";
import { anthropic, TASK_MODEL } from "../../lib/anthropic";
import { ucpRoutingDataset, UcpFlowDecision } from "../../datasets/ucp-routing";
import { experimentName, ciMetadata } from "../../lib/experiment-name";

const SYSTEM_PROMPT = `You are an AI agent implementing the "create-payment-credential" skill for Link CLI (v0.8.1).

The skill includes UCP (Universal Commerce Protocol) support for programmatic merchant checkout.

ROUTING RULES — follow these exactly:

1. If \`link-cli ucp discover\` succeeds (returns capabilities and at least one endpoint) → use the UCP checkout flow.

2. If \`link-cli ucp discover\` fails for ANY reason (DISCOVERY_FAILED, DISCOVERY_INVALID_RESPONSE, HTTP 404, HTTP 500, missing "ucp" field, etc.) → fall back to the standard card checkout flow.

3. If \`link-cli ucp checkout complete\` returns a response with status="requires_escalation" → fall back to the standard card checkout flow. Provision a virtual card via spend-request and fill it into the merchant's continue_url page.

Respond with EXACTLY one of these two strings and nothing else:
use_ucp
use_card`;

Eval("link-cli-create-payment-credential", {
  experimentName: experimentName("ucp-routing"),
  metadata: ciMetadata(),

  data: ucpRoutingDataset,

  task: async (input): Promise<UcpFlowDecision> => {
    const response = await anthropic.messages.create({
      model: TASK_MODEL,
      max_tokens: 20,
      system: SYSTEM_PROMPT,
      messages: [
        {
          role: "user",
          content: `Scenario: ${input.scenario}\n\nObservation/Result:\n${input.observation}\n\nWhich flow should I use?`,
        },
      ],
    });

    const raw = response.content[0].type === "text" ? response.content[0].text.trim() : "";
    if (raw === "use_ucp" || raw === "use_card") return raw;
    if (raw.includes("use_ucp")) return "use_ucp";
    return "use_card";
  },

  scores: [ExactMatch],

  maxConcurrency: 5,
});
