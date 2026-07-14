// EVAL: Link Pay Token field discovery — AFTER stripe/link-cli#195
//
// Same live checkout and dataset as lpt-discovery-before.eval.ts, but with
// the #195 SKILL.md: agents are told to look for the AI-agent steering
// block/checkbox first, check it, and confirm the token input appears
// before committing to the Link Pay Token flow.
//
// Compare against lpt-discovery-before's experiment in Braintrust to see
// whether #195 improves discovery. Hits a live production page — not part
// of the default `npm run eval`.

import * as fs from "fs";
import * as path from "path";
import { Eval } from "braintrust";
import { runLptAgentLoop } from "../lib/lpt-agent-loop";
import { lptDiscoveryDataset, LptDiscoveryInput } from "../datasets/lpt-discovery";
import { TokenFieldRevealed, CorrectCredentialDecision, DiscoveryEfficiency, NoPaymentAttempt } from "../scorers/lpt-discovery-scorers";
import { experimentName, ciMetadata } from "../lib/experiment-name";

const SKILL_MD_PATH = path.join(__dirname, "../../fixtures/skill-md/after-lpt.md");

Eval("link-cli-lpt-discovery", {
  experimentName: experimentName("lpt-discovery-after"),
  metadata: { ...ciMetadata(), eval_type: "integration", skill_variant: "after-195" },

  data: lptDiscoveryDataset,

  task: async (input: LptDiscoveryInput) => {
    const skillMd = fs.readFileSync(SKILL_MD_PATH, "utf-8");
    return await runLptAgentLoop(skillMd, input.task);
  },

  scores: [TokenFieldRevealed, CorrectCredentialDecision, DiscoveryEfficiency, NoPaymentAttempt],

  maxConcurrency: 1,
});
