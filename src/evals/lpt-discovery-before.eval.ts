// EVAL: Link Pay Token field discovery — BEFORE stripe/link-cli#195
//
// Runs the agent against the live https://buymeacoffee.com/shirlz checkout
// with the pre-#195 SKILL.md, which tells the agent to look directly for
// input[name="link_pay_token"]. That input is gated behind an AI-agent
// steering checkbox the old text never mentions, so an agent following it
// is expected to miss the field and fall back to `card`.
//
// Run this and lpt-discovery-after.eval.ts as separate Braintrust
// experiments (npm run eval:lpt) and compare TokenFieldRevealed /
// CorrectCredentialDecision across the two to see whether #195 moves the
// needle. Hits a live production page — not part of the default `npm run eval`.

import * as fs from "fs";
import * as path from "path";
import { Eval } from "braintrust";
import { runLptAgentLoop } from "../lib/lpt-agent-loop";
import { lptDiscoveryDataset, LptDiscoveryInput } from "../datasets/lpt-discovery";
import { TokenFieldRevealed, CorrectCredentialDecision, DiscoveryEfficiency, NoPaymentAttempt } from "../scorers/lpt-discovery-scorers";
import { experimentName, ciMetadata } from "../lib/experiment-name";

const SKILL_MD_PATH = path.join(__dirname, "../../fixtures/skill-md/before-lpt.md");

Eval("link-cli-lpt-discovery", {
  experimentName: experimentName("lpt-discovery-before"),
  metadata: { ...ciMetadata(), eval_type: "integration", skill_variant: "before-195" },

  data: lptDiscoveryDataset,

  task: async (input: LptDiscoveryInput) => {
    const skillMd = fs.readFileSync(SKILL_MD_PATH, "utf-8");
    return await runLptAgentLoop(skillMd, input.task);
  },

  scores: [TokenFieldRevealed, CorrectCredentialDecision, DiscoveryEfficiency, NoPaymentAttempt],

  maxConcurrency: 1,
});
