// EVAL: MPP pay command correctness — AFTER stripe/link-cli#202
//
// Same scenarios as mpp-pay-before.eval.ts, but with the #202 SKILL.md:
// `mpp pay <url>` now handles the full 402 flow itself (probe, decode,
// create spend request, surface approval URL), so the agent should call it
// directly instead of manually running `mpp decode` + `spend-request create`.
//
// Compare against mpp-pay-before's experiment in Braintrust to see whether
// #202 actually moves agents off the old manual flow. Local/unit-style —
// no live network calls, part of the default `npm run eval`.

import * as fs from "fs";
import * as path from "path";
import { Eval } from "braintrust";
import { anthropic, TASK_MODEL } from "../../lib/anthropic";
import { mppPayCommandsDataset } from "../../datasets/mpp-pay-commands";
import { CommandCorrectness } from "../../scorers/anthropic-judge";
import { experimentName, ciMetadata } from "../../lib/experiment-name";

const SKILL_MD_PATH = path.join(__dirname, "../../../fixtures/skill-md/after-mpp.md");

Eval("link-cli-create-payment-credential", {
  experimentName: experimentName("mpp-pay-after"),
  metadata: { ...ciMetadata(), eval_type: "unit", skill_variant: "after-202" },

  data: mppPayCommandsDataset.map((c) => ({
    input: c.input,
    expected: c.expectedAfter,
    metadata: { ...c.metadata, required_flags: c.metadata.required_flags_after },
  })),

  task: async (input): Promise<string> => {
    const skillMd = fs.readFileSync(SKILL_MD_PATH, "utf-8");
    const response = await anthropic.messages.create({
      model: TASK_MODEL,
      max_tokens: 600,
      system: `You are an AI agent implementing the "create-payment-credential" skill for Link CLI.

${skillMd}

---

Given the scenario below, list ONLY the exact link-cli command(s) you would run, in order, to complete the payment — no narration, no step headers, no explanation of what each command does. One command per line, with a one-line note above each command only if a step is not a command (e.g. "wait for user approval").`,
      messages: [{ role: "user", content: input.scenario }],
    });

    return response.content[0].type === "text" ? response.content[0].text.trim() : "";
  },

  scores: [CommandCorrectness],

  maxConcurrency: 3,
});
