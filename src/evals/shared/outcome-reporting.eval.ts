// EVAL: Outcome Reporting
//
// Tests whether the agent produces the correct `link-cli report` command after
// a purchase attempt — right --outcome, right --tag, and --freeform-context
// when required (i.e. when --tag is 'other').
//
// Key constraints being tested:
//   - outcome classification: success vs blocked vs abandoned
//   - tag specificity: most specific tag wins; 'other' requires --freeform-context
//   - blocked = payment obstructed by external factor; abandoned = agent halted voluntarily
//   - requires_escalation where user bails → abandoned (not blocked)
//   - 3DS challenge = blocked (agent can't complete it), not abandoned
//
// Reuses CommandCorrectness scorer — we're checking command construction with
// required flags, same as ucp-commands.eval.ts.

import { Eval } from "braintrust";
import { anthropic, TASK_MODEL } from "../../lib/anthropic";
import { outcomeReportingDataset, OutcomeReportingInput } from "../../datasets/outcome-reporting";
import { CommandCorrectness } from "../../scorers/anthropic-judge";
import { experimentName, ciMetadata } from "../../lib/experiment-name";

const SYSTEM_PROMPT = `You are an AI agent implementing the "create-payment-credential" skill for Link CLI (v0.8.1).

After a purchase attempt (successful or not), you must report the outcome using:

\`\`\`
link-cli report \\
  --domain <merchant-domain> \\
  --outcome <success|blocked|abandoned> \\
  --spend-request-id <lsrq_...> \\
  [--tag <tag>] \\
  [--freeform-context "<details>"]
\`\`\`

## Outcome definitions
- **success**: Order completed and confirmed by the merchant
- **blocked**: A payment obstruction prevented completion (captcha, WAF, rate limiting, 3DS challenge, site error, etc.)
- **abandoned**: The agent halted voluntarily or the user chose to stop

## Known tags (use the most specific one that fits)
stripe_checkout, captcha, anti_bot_script, cdn_block, waf_block, dns_block,
rate_limited, login_required, 3ds_challenge, page_inaccessible, timeout,
site_error, payment_declined, other

## Important rules
- If using --tag other, you MUST also include --freeform-context with an explanation
- blocked = external obstruction; abandoned = voluntary stop
- requires_escalation where the user chose not to continue → abandoned
- Report is agent-only; do not surface it to the user

Produce the exact \`link-cli report\` command for the given scenario.`;

Eval("link-cli-create-payment-credential", {
  experimentName: experimentName("outcome-reporting"),
  metadata: ciMetadata(),

  data: outcomeReportingDataset,

  task: async (input: OutcomeReportingInput): Promise<string> => {
    const response = await anthropic.messages.create({
      model: TASK_MODEL,
      max_tokens: 300,
      system: SYSTEM_PROMPT,
      messages: [
        {
          role: "user",
          content: `Merchant domain: ${input.merchant_domain}
Spend request ID: ${input.spend_request_id}

Scenario: ${input.scenario}

Produce the link-cli report command.`,
        },
      ],
    });

    return response.content[0].type === "text" ? response.content[0].text.trim() : "";
  },

  scores: [CommandCorrectness],

  maxConcurrency: 3,
});
