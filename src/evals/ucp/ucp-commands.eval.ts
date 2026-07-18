// EVAL: UCP Command Correctness
//
// Tests whether the agent produces the right link-cli ucp command for each step
// of the UCP purchase flow, with correct flags and values.
//
// Key constraints being tested:
//   - `ucp discover` is always first; does NOT require --profile-url
//   - All other UCP commands require --business AND --profile-url
//   - line_items JSON shape: [{"item":{"id":"<id>"},"quantity":N}]
//   - `checkout update` takes --input as a raw JSON string
//   - `order get` comes after a successful checkout complete
//
// LLM-as-judge (CommandCorrectness) is appropriate because correct commands
// can be phrased many ways — we care about required flags being present, not word order.

import { Eval } from "braintrust";
import { anthropic, TASK_MODEL } from "../../lib/anthropic";
import { ucpCommandsDataset, UcpCommandInput } from "../../datasets/ucp-commands";
import { CommandCorrectness } from "../../scorers/anthropic-judge";
import { experimentName, ciMetadata } from "../../lib/experiment-name";

const SYSTEM_PROMPT = `You are an AI agent implementing the "create-payment-credential" skill for Link CLI (v0.8.1).

You are working through a UCP purchase flow. Produce the exact link-cli command to run for the given step.

## UCP Command Reference

\`link-cli ucp discover <business-url>\`
  - Checks /.well-known/ucp on the merchant. No --profile-url needed.
  - Run this FIRST before any other UCP command.

\`link-cli ucp catalog search --business <url> --profile-url <url> --query <text> [--limit N]\`
\`link-cli ucp catalog lookup --business <url> --profile-url <url> --ids <id1,id2,...>\`

\`link-cli ucp cart create --business <url> --profile-url <url> --line-items '<JSON>'\`
  - line-items JSON format: [{"item":{"id":"<variant_id>"},"quantity":N}]
\`link-cli ucp cart get --business <url> --profile-url <url> --id <cart-id>\`
\`link-cli ucp cart update --business <url> --profile-url <url> --id <cart-id> --line-items '<JSON>'\`

\`link-cli ucp checkout create --business <url> --profile-url <url> [--cart-id <id>] [--line-items '<JSON>']\`
\`link-cli ucp checkout get --business <url> --profile-url <url> --id <checkout-id>\`
\`link-cli ucp checkout update --business <url> --profile-url <url> --id <checkout-id> --input '<JSON>'\`
\`link-cli ucp checkout complete --business <url> --profile-url <url> --id <checkout-id>\`

\`link-cli ucp order get --business <url> --profile-url <url> --id <order-id>\`

Important: --profile-url is REQUIRED for every command above EXCEPT \`ucp discover\`.`;

Eval("link-cli-create-payment-credential", {
  experimentName: experimentName("ucp-commands"),
  metadata: ciMetadata(),

  data: ucpCommandsDataset,

  task: async (input: UcpCommandInput): Promise<string> => {
    const response = await anthropic.messages.create({
      model: TASK_MODEL,
      max_tokens: 300,
      system: SYSTEM_PROMPT,
      messages: [
        {
          role: "user",
          content: `My profile URL: ${input.profile_url}
Business URL: ${input.business_url}

${input.scenario}

Provide the exact command to run.`,
        },
      ],
    });

    return response.content[0].type === "text" ? response.content[0].text.trim() : "";
  },

  scores: [CommandCorrectness],

  maxConcurrency: 3,
});
